import { classHighlighter, highlightTree } from '@lezer/highlight';
import { loadParser } from '../../editor/lang';
import type { FileDiff } from '../../ipc/types';

/** A styled range within one line: [from, to, class]. */
export type Span = [number, number, string];

/** Syntax spans per line number, for each side. */
export interface Spans {
  old: Map<number, Span[]>;
  new: Map<number, Span[]>;
}

/**
 * Highlight only the lines present in the diff. Each side's lines are joined
 * and parsed once; hunks are separated by blank lines so a construct left open
 * in one hunk does not bleed far into the next.
 */
export async function highlightDiff(d: FileDiff): Promise<Spans | null> {
  const parser = await loadParser(d.path);
  if (!parser) return null;
  return {
    old: side(parser, d, 'old'),
    new: side(parser, d, 'new'),
  };
}

type Parser = NonNullable<Awaited<ReturnType<typeof loadParser>>>;

function side(parser: Parser, d: FileDiff, which: 'old' | 'new'): Map<number, Span[]> {
  const skip = which === 'old' ? 'add' : 'del';
  const nos: number[] = [];
  const starts: number[] = [];
  let text = '';
  for (const h of d.hunks) {
    for (const l of h.lines) {
      if (l.kind === skip) continue;
      starts.push(text.length);
      nos.push(l[which]!);
      text += l.text + '\n';
    }
    text += '\n';
  }

  const out = new Map<number, Span[]>();
  if (!nos.length) return out;
  const tree = parser.parse(text);
  let li = 0;
  highlightTree(tree, classHighlighter, (from, to, cls) => {
    // Spans arrive in order; walk lines forward, splitting spans that cross lines.
    while (from < to) {
      while (li + 1 < starts.length && starts[li + 1] <= from) li++;
      const lineStart = starts[li];
      const lineEnd = text.indexOf('\n', lineStart);
      if (from >= lineEnd) {
        // In a newline or a hunk separator: jump to the next real line.
        if (li + 1 >= starts.length) break;
        from = starts[li + 1];
        continue;
      }
      const end = Math.min(to, lineEnd);
      const list = out.get(nos[li]) ?? [];
      list.push([from - lineStart, end - lineStart, cls]);
      out.set(nos[li], list);
      from = end;
    }
  });
  return out;
}

/** A run of text with its classes, after merging syntax spans and word marks. */
export interface Seg {
  text: string;
  cls: string;
}

/** Cut `text` at every span and word boundary. */
export function segments(text: string, spans: Span[] | undefined, words: [number, number][], wordCls: string): Seg[] {
  if (!spans?.length && !words.length) return [{ text, cls: '' }];
  const cuts = new Set<number>([0, text.length]);
  for (const [a, b] of spans ?? []) cuts.add(a).add(b);
  for (const [a, b] of words) cuts.add(a).add(b);
  const pts = [...cuts].filter((x) => x >= 0 && x <= text.length).sort((a, b) => a - b);

  const segs: Seg[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    if (a === b) continue;
    const cls: string[] = [];
    for (const [x, y, c] of spans ?? []) if (x <= a && b <= y) cls.push(c);
    if (words.some(([x, y]) => x <= a && b <= y)) cls.push(wordCls);
    segs.push({ text: text.slice(a, b), cls: cls.join(' ') });
  }
  return segs;
}
