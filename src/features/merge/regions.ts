import { invertedEffects } from '@codemirror/commands';
import { EditorState, Facet, StateEffect, StateField, type Text, type Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { Chunk, ChunkKind } from '../../ipc/types';

/**
 * Changed regions of the result editor, mapped through every edit.
 * Each side of a region is accepted (`used`), removed (`dropped`), still
 * `open`, or `none` when that side did not change it. The region text is
 * rebuilt from the accepted sides, so any chunk can be swapped at any time.
 * Typing inside an open conflict resolves it. All of it is undoable.
 */
export type St = 'none' | 'open' | 'used' | 'dropped';
export type SideName = 'ours' | 'theirs';
export type Pick = 'ours' | 'theirs' | 'both';

export interface Region {
  id: number;
  kind: ChunkKind;
  from: number;
  to: number;
  ours: St;
  theirs: St;
  /** Hand-edited inside: a conflict counts as resolved. */
  edited: boolean;
  chunk: Chunk;
}

/** The texts chunks are copied from. */
export interface Sources {
  base: Text;
  ours: Text;
  theirs: Text;
  sep: string;
}

interface PickVal {
  id: number;
  ours: St;
  theirs: St;
  edited: boolean;
}

/** Start of 0-based line `i`; the doc end past the last line. */
export const posOf = (doc: Text, i: number) => (i < doc.lines ? doc.line(i + 1).from : doc.length);

/** 0-based line where a region starts / ends (exclusive). */
export const startLine = (doc: Text, pos: number) => doc.lineAt(pos).number - 1;
export function endLine(doc: Text, pos: number) {
  const l = doc.lineAt(pos);
  return pos === l.from ? l.number - 1 : l.number;
}

export const sources = Facet.define<Sources, Sources | null>({ combine: (v) => v[0] ?? null });
const setPick = StateEffect.define<PickVal>();

/** Side states a chunk starts with: clean changes applied, conflicts open. */
export function initial(kind: ChunkKind): { ours: St; theirs: St } {
  switch (kind) {
    case 'ours':
      return { ours: 'used', theirs: 'none' };
    case 'theirs':
      return { ours: 'none', theirs: 'used' };
    case 'both':
      return { ours: 'used', theirs: 'used' };
    case 'conflict':
      return { ours: 'open', theirs: 'open' };
  }
}

export const isOpen = (r: Region) => r.kind === 'conflict' && !r.edited && (r.ours === 'open' || r.theirs === 'open');

/** Changed since load: worth keeping as a draft. */
export function touched(r: Region) {
  const i = initial(r.kind);
  return r.edited || r.ours !== i.ours || r.theirs !== i.theirs;
}

export function newRegions(doc: Text, chunks: Chunk[]): Region[] {
  return chunks.map((c, id) => ({
    id,
    kind: c.kind,
    from: posOf(doc, c.result[0]),
    to: posOf(doc, c.result[1]),
    ...initial(c.kind),
    edited: false,
    chunk: c,
  }));
}

export const regions = StateField.define<Region[]>({
  create: () => [],
  update(list, tr) {
    let out = list;
    if (tr.docChanged) {
      out = out.map((r) => {
        const from = tr.changes.mapPos(r.from, -1);
        return { ...r, from, to: Math.max(from, tr.changes.mapPos(r.to, 1)) };
      });
    }
    for (const e of tr.effects) {
      if (e.is(setPick)) out = out.map((r) => (r.id === e.value.id ? { ...r, ...e.value } : r));
    }
    return out;
  },
});

/** Did this update accept / remove anything (incl. undo)? */
export const picked = (trs: readonly Transaction[]) => trs.some((tr) => tr.effects.some((e) => e.is(setPick)));

/** Typing inside an open conflict resolves it. */
export const editResolves = EditorState.transactionExtender.of((tr) => {
  if (!tr.docChanged || tr.effects.some((e) => e.is(setPick))) return null;
  const hit: PickVal[] = [];
  for (const r of tr.startState.field(regions)) {
    if (!isOpen(r)) continue;
    let touch = false;
    tr.changes.iterChangedRanges((a, b) => {
      if (a <= r.to && b >= r.from) touch = true;
    });
    if (touch) hit.push({ id: r.id, ours: r.ours, theirs: r.theirs, edited: true });
  }
  return hit.length ? { effects: hit.map((v) => setPick.of(v)) } : null;
});

export const undoPick = invertedEffects.of((tr) => {
  const before = tr.startState.field(regions);
  return tr.effects.flatMap((e) => {
    if (!e.is(setPick)) return [];
    const r = before.find((x) => x.id === e.value.id);
    return r ? [setPick.of({ id: r.id, ours: r.ours, theirs: r.theirs, edited: r.edited })] : [];
  });
});

function slice(doc: Text, [a, b]: number[], sep: string) {
  return doc.sliceString(posOf(doc, a), posOf(doc, b), sep);
}

/** Region text for the given side states: accepted sides, ours first, else base. */
function textFor(src: Sources, r: Region, ours: St, theirs: St) {
  const c = r.chunk;
  const o = ours === 'used' ? slice(src.ours, c.ours, src.sep) : null;
  const t = theirs === 'used' ? slice(src.theirs, c.theirs, src.sep) : null;
  // Same change on both sides: one copy.
  if (r.kind === 'both') return (o ?? t) ?? slice(src.base, c.base, src.sep);
  if (o !== null && t !== null) return o && t && !o.endsWith(src.sep) ? o + src.sep + t : o + t;
  return o ?? t ?? slice(src.base, c.base, src.sep);
}

/** Set both side states of a region and rewrite its text. */
function choose(view: EditorView, id: number, ours: St, theirs: St) {
  const src = view.state.facet(sources);
  const r = view.state.field(regions).find((x) => x.id === id);
  if (!src || !r) return;
  view.dispatch({
    changes: { from: r.from, to: r.to, insert: textFor(src, r, ours, theirs) },
    effects: setPick.of({ id, ours, theirs, edited: false }),
    selection: { anchor: r.from },
    userEvent: 'input.resolve',
  });
}

/**
 * Hand-edited region: keep the user's text. Accept adds that side's text
 * (ours at the top, theirs at the bottom); Remove takes it out if it is
 * still there verbatim, else only the state changes.
 */
function patch(view: EditorView, r: Region, side: SideName, st: 'used' | 'dropped') {
  const src = view.state.facet(sources);
  if (!src) return;
  const add = slice(src[side], r.chunk[side], src.sep);
  const cur = view.state.sliceDoc(r.from, r.to);
  let changes: { from: number; to?: number; insert?: string } | undefined;
  if (st === 'used' && add) {
    if (side === 'ours') changes = { from: r.from, insert: add };
    else changes = { from: r.to, insert: cur && !cur.endsWith(src.sep) ? src.sep + add : add };
  } else if (st === 'dropped' && add) {
    const at = side === 'ours' ? cur.indexOf(add) : cur.lastIndexOf(add);
    if (at >= 0) changes = { from: r.from + at, to: r.from + at + add.length };
  }
  view.dispatch({
    changes,
    effects: setPick.of({ id: r.id, ours: r.ours, theirs: r.theirs, [side]: st, edited: true }),
    userEvent: 'input.resolve',
  });
}

/** Accept (`used`) or remove (`dropped`) one side of a conflict. */
export function setSide(view: EditorView, id: number, side: SideName, st: 'used' | 'dropped') {
  const r = view.state.field(regions).find((x) => x.id === id);
  if (!r || r[side] === 'none') return;
  if (r.kind === 'both') return choose(view, id, st, st);
  if (r.edited) return patch(view, r, side, st);
  const next = { ours: r.ours, theirs: r.theirs, [side]: st };
  choose(view, id, next.ours, next.theirs);
}

/** Resolve a conflict with ours, theirs, or both (ours first). */
export function apply(view: EditorView, id: number, how: Pick) {
  const use = (s: SideName) => (how === s || how === 'both' ? 'used' : 'dropped');
  choose(view, id, use('ours'), use('theirs'));
}

export const openCount = (state: EditorState) => state.field(regions).filter(isOpen).length;

/** Move to the next / previous open conflict (wraps). */
export function jump(view: EditorView, dir: 1 | -1) {
  const open = view.state.field(regions).filter(isOpen);
  if (!open.length) return false;
  const at = view.state.selection.main.head;
  const next =
    dir > 0 ? (open.find((r) => r.from > at) ?? open[0]) : ([...open].reverse().find((r) => r.from < at) ?? open[open.length - 1]);
  view.dispatch({
    selection: { anchor: next.from },
    effects: EditorView.scrollIntoView(next.from, { y: 'center' }),
  });
  view.focus();
  return true;
}
