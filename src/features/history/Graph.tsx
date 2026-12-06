import { For } from 'solid-js';
import type { GraphRow } from '../../ipc/types';

export const LANE_W = 14;
const LANES = 6; // colors cycle through --lane-0..5

const x = (col: number) => col * LANE_W + LANE_W / 2;
const color = (col: number) => `var(--lane-${col % LANES})`;

/** Straight line for a lane that keeps its column, an S-curve for one that moves. */
function seg(from: number, to: number, y0: number, y1: number) {
  if (from === to) return `M${x(from)} ${y0}V${y1}`;
  const mid = (y0 + y1) / 2;
  return `M${x(from)} ${y0}C${x(from)} ${mid} ${x(to)} ${mid} ${x(to)} ${y1}`;
}

/** One row of the commit graph, drawn from Rust's lane segments. */
export function Graph(props: { g: GraphRow; width: number; h: number; head: boolean }) {
  const mid = () => props.h / 2;
  return (
    <svg width={props.width} height={props.h} style={{ flex: 'none', display: 'block' }} aria-hidden="true">
      <g fill="none" stroke-width="1.6">
        {/* Lanes entering this row: colored by the lane they come from. */}
        <For each={props.g.top}>{([a, b]) => <path d={seg(a, b, 0, mid())} stroke={color(a)} />}</For>
        {/* Lanes leaving: colored by the lane they go to. */}
        <For each={props.g.bottom}>{([a, b]) => <path d={seg(a, b, mid(), props.h)} stroke={color(b)} />}</For>
      </g>
      <circle
        cx={x(props.g.col)}
        cy={mid()}
        r={props.head ? 4.5 : 3.5}
        fill={props.g.merge ? 'var(--bg)' : color(props.g.col)}
        stroke={color(props.g.col)}
        stroke-width={props.g.merge || props.head ? 2 : 0}
      />
    </svg>
  );
}
