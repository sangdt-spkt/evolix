import { batch, createEffect, createMemo, createRoot, createSignal, on } from 'solid-js';
import { createStore, produce } from 'solid-js/store';
import { fileRead, treeList } from '../ipc/tree';
import type { FileBlob, TreeEntry } from '../ipc/types';
import { repoStore } from './repo';
import { notifyError } from './toast';
import { setView } from './ui';

/** A visible row of the tree. */
export interface TreeRow {
  entry: TreeEntry;
  depth: number;
  open: boolean;
}

/**
 * Lazy file tree: a directory is listed only when first expanded.
 * `kids[dir]` holds loaded listings ('' = root); `open[dir]` marks expanded dirs.
 */
function createFileStore() {
  const [tree, setTree] = createStore({
    kids: {} as Record<string, TreeEntry[]>,
    open: {} as Record<string, boolean>,
    loading: {} as Record<string, boolean>,
  });
  const [filter, setFilter] = createSignal('');
  const [sel, setSel] = createSignal<string | null>(null);
  const [blob, setBlob] = createSignal<FileBlob | null>(null);
  const [reading, setReading] = createSignal(false);

  const repoId = () => repoStore.repo()?.id;

  async function loadDir(dir: string) {
    const id = repoId();
    if (id === undefined || tree.loading[dir]) return;
    setTree('loading', dir, true);
    try {
      const list = await treeList(id, dir);
      if (repoId() === id) setTree('kids', dir, list);
    } catch (e) {
      notifyError(e);
    } finally {
      setTree('loading', dir, false);
    }
  }

  function toggle(dir: string) {
    const open = !tree.open[dir];
    setTree('open', dir, open);
    if (open && !tree.kids[dir]) void loadDir(dir);
  }

  /** Re-list the root and every expanded dir (keeps expansion state). */
  async function refresh() {
    const dirs = ['', ...Object.keys(tree.open).filter((d) => tree.open[d])];
    await Promise.all(dirs.map(loadDir));
  }

  async function openFile(path: string) {
    const id = repoId();
    if (id === undefined) return;
    batch(() => {
      setSel(path);
      setView('file');
      setReading(true);
    });
    try {
      const b = await fileRead(id, path);
      if (sel() === path) setBlob(b);
    } catch (e) {
      notifyError(e);
    } finally {
      if (sel() === path) setReading(false);
    }
  }

  /** Visible rows: depth-first over expanded dirs, or a flat match list when filtering. */
  const rows = createMemo<TreeRow[]>(() => {
    const q = filter().trim().toLowerCase();
    if (q) {
      return Object.values(tree.kids)
        .flat()
        .filter((e) => !e.dir && e.name.toLowerCase().includes(q))
        .sort((a, b) => a.path.localeCompare(b.path))
        .map((entry) => ({ entry, depth: 0, open: false }));
    }
    const out: TreeRow[] = [];
    const walk = (dir: string, depth: number) => {
      for (const entry of tree.kids[dir] ?? []) {
        const open = entry.dir && !!tree.open[entry.path];
        out.push({ entry, depth, open });
        if (open) walk(entry.path, depth + 1);
      }
    };
    walk('', 0);
    return out;
  });

  // New repo: reset and list the root.
  createEffect(
    on(repoId, (id) => {
      batch(() => {
        setTree(produce((t) => ((t.kids = {}), (t.open = {}), (t.loading = {}))));
        setSel(null);
        setBlob(null);
        setFilter('');
      });
      if (id !== undefined) void loadDir('');
    }),
  );

  return { tree, rows, filter, setFilter, sel, blob, reading, toggle, refresh, openFile };
}

export const fileStore = createRoot(createFileStore);
