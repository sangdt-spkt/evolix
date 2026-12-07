import type { Accessor } from 'solid-js';
import { hunkIndices } from './rows';

/** What a view exposes so the header can jump between hunks. */
export interface Nav {
  rows: Accessor<{ t: string }[]>;
  scrollTo: (rowIndex: number) => void;
  offset: () => number;
  rowH: () => number;
}

/** Jump to the next (+1) or previous (−1) hunk relative to the scroll position. */
export function jump(nav: Nav | undefined, dir: 1 | -1) {
  if (!nav) return;
  const heads = hunkIndices(nav.rows());
  // Approximate current row from scroll offset (exact for unified; close for split).
  const at = Math.floor(nav.offset() / nav.rowH() + 0.5);
  const target = dir > 0 ? heads.find((i) => i > at) : [...heads].reverse().find((i) => i < at);
  if (target !== undefined) nav.scrollTo(target);
}
