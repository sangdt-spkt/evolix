import type { DiffLine, FileDiff, Hunk } from '../../ipc/types';

export type UniRow = { t: 'hunk'; idx: number; hunk: Hunk } | { t: 'line'; line: DiffLine };

export type SplitRow =
  | { t: 'hunk'; idx: number; hunk: Hunk }
  /** `null` side = filler (the other side has a line here). */
  | { t: 'pair'; l: DiffLine | null; r: DiffLine | null };

/** Unified: hunk header, then lines in order (deletions before additions). */
export function unifiedRows(d: FileDiff): UniRow[] {
  const rows: UniRow[] = [];
  d.hunks.forEach((h, idx) => {
    rows.push({ t: 'hunk', idx, hunk: h });
    for (const line of h.lines) rows.push({ t: 'line', line });
  });
  return rows;
}

/** Split: context on both sides; a run of deletions pairs with the following additions. */
export function splitRows(d: FileDiff): SplitRow[] {
  const rows: SplitRow[] = [];
  d.hunks.forEach((h, idx) => {
    rows.push({ t: 'hunk', idx, hunk: h });
    let dels: DiffLine[] = [];
    let adds: DiffLine[] = [];
    const flush = () => {
      for (let i = 0; i < Math.max(dels.length, adds.length); i++) {
        rows.push({ t: 'pair', l: dels[i] ?? null, r: adds[i] ?? null });
      }
      dels = [];
      adds = [];
    };
    for (const line of h.lines) {
      if (line.kind === 'del') dels.push(line);
      else if (line.kind === 'add') adds.push(line);
      else {
        flush();
        rows.push({ t: 'pair', l: line, r: line });
      }
    }
    flush();
  });
  return rows;
}

/** Row indices of hunk headers, for prev/next navigation. */
export const hunkIndices = (rows: { t: string }[]) => rows.flatMap((r, i) => (r.t === 'hunk' ? [i] : []));
