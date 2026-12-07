import type { EditorView } from '@codemirror/view';
import { endLine, regions, startLine } from './regions';

type Side = 'ours' | 'theirs';
/** [result line, side line] pairs; piecewise linear in between. */
type Points = [number, number][];

/** Anchor lines of each region in the result and in one side. */
function points(result: EditorView, side: EditorView, which: Side): Points {
  const doc = result.state.doc;
  const pts: Points = [[0, 0]];
  for (const r of result.state.field(regions)) {
    const [a, b] = r.chunk[which];
    pts.push([startLine(doc, r.from), a], [endLine(doc, r.to), b]);
  }
  pts.push([doc.lines, side.state.doc.lines]);
  return pts;
}

function interp(pts: Points, x: number, from: 0 | 1): number {
  const to = from === 0 ? 1 : 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p, q] = [pts[i], pts[i + 1]];
    if (x < q[from] || i === pts.length - 2) {
      const span = q[from] - p[from];
      if (span <= 0) return p[to];
      const t = Math.min(1, Math.max(0, (x - p[from]) / span));
      return p[to] + t * (q[to] - p[to]);
    }
  }
  return x;
}

/** Fractional 0-based line at the top of the viewport. */
function topLine(view: EditorView) {
  const h = view.scrollDOM.scrollTop - view.documentPadding.top;
  const block = view.lineBlockAtHeight(Math.max(0, h));
  const frac = block.height ? (h - block.top) / block.height : 0;
  return view.state.doc.lineAt(block.from).number - 1 + Math.min(1, Math.max(0, frac));
}

/**
 * Keep three editors scrolled to matching lines, whichever one the user
 * scrolls. Returns a function that unlinks them.
 */
export function linkScroll(ours: EditorView, result: EditorView, theirs: EditorView) {
  const views = [ours, result, theirs];
  /** Views whose next scroll event we caused ourselves. */
  const muted = new Set<EditorView>();

  function scrollTo(view: EditorView, line: number, left: number) {
    const doc = view.state.doc;
    const i = Math.min(doc.lines - 1, Math.floor(line));
    const block = view.lineBlockAt(doc.line(i + 1).from);
    const top = Math.round(block.top + (line - i) * block.height + view.documentPadding.top);
    const el = view.scrollDOM;
    const [oldTop, oldLeft] = [el.scrollTop, el.scrollLeft];
    el.scrollTop = top;
    el.scrollLeft = left;
    if (el.scrollTop !== oldTop || el.scrollLeft !== oldLeft) muted.add(view);
  }

  function follow(lead: EditorView) {
    const left = lead.scrollDOM.scrollLeft;
    const line = topLine(lead);
    const toResult = (side: EditorView, which: Side) => interp(points(result, side, which), line, 1);
    const r = lead === result ? line : lead === ours ? toResult(ours, 'ours') : toResult(theirs, 'theirs');
    if (lead !== result) scrollTo(result, r, left);
    if (lead !== ours) scrollTo(ours, interp(points(result, ours, 'ours'), r, 0), left);
    if (lead !== theirs) scrollTo(theirs, interp(points(result, theirs, 'theirs'), r, 0), left);
  }

  const handlers = views.map((v) => {
    const h = () => {
      if (muted.delete(v)) return;
      follow(v);
    };
    v.scrollDOM.addEventListener('scroll', h, { passive: true });
    return h;
  });

  return () => views.forEach((v, i) => v.scrollDOM.removeEventListener('scroll', handlers[i]));
}
