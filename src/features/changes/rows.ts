import type { Area, Change } from '../../ipc/types';
import { AREAS } from '../../stores/status';

export type Row =
  | { kind: 'group'; area: Area; count: number; open: boolean }
  | { kind: 'dir'; area: Area; path: string; name: string; depth: number; open: boolean }
  | { kind: 'file'; area: Area; change: Change; depth: number };

export const TITLES: Record<Area, string> = {
  conflict: 'Conflicts',
  staged: 'Staged',
  unstaged: 'Unstaged',
  untracked: 'Untracked',
};

/**
 * Flatten all lists into rows for one virtual list.
 * `closed` holds keys of collapsed groups (`area`) and dirs (`area:dir`).
 */
export function buildRows(lists: Record<Area, Change[]>, mode: 'list' | 'tree', closed: Set<string>): Row[] {
  const rows: Row[] = [];
  for (const area of AREAS) {
    const list = lists[area];
    if (!list.length) continue;
    const open = !closed.has(area);
    rows.push({ kind: 'group', area, count: list.length, open });
    if (!open) continue;
    if (mode === 'list') {
      for (const change of list) rows.push({ kind: 'file', area, change, depth: 0 });
    } else {
      pushTree(rows, area, list, closed);
    }
  }
  return rows;
}

interface Node {
  dirs: Map<string, Node>;
  files: Change[];
}

function pushTree(rows: Row[], area: Area, list: Change[], closed: Set<string>) {
  const root: Node = { dirs: new Map(), files: [] };
  for (const c of list) {
    const parts = c.path.split('/');
    let node = root;
    for (const part of parts.slice(0, -1)) {
      if (!node.dirs.has(part)) node.dirs.set(part, { dirs: new Map(), files: [] });
      node = node.dirs.get(part)!;
    }
    node.files.push(c);
  }

  const walk = (node: Node, prefix: string, depth: number) => {
    for (const [name, child] of [...node.dirs].sort(([a], [b]) => a.localeCompare(b))) {
      // Compress single-child chains: `src/features/diff`.
      let label = name;
      let dir = child;
      while (dir.files.length === 0 && dir.dirs.size === 1) {
        const [next, sub] = [...dir.dirs][0];
        label += `/${next}`;
        dir = sub;
      }
      const path = prefix + label;
      const open = !closed.has(`${area}:${path}`);
      rows.push({ kind: 'dir', area, path, name: label, depth, open });
      if (open) walk(dir, `${path}/`, depth + 1);
    }
    for (const change of node.files) rows.push({ kind: 'file', area, change, depth });
  };
  walk(root, '', 0);
}
