import { batch, createEffect, createMemo, createRoot, createSignal, on } from 'solid-js';
import { discard, stage, statusLoad, unstage } from '../ipc/status';
import type { Area, Change, Status } from '../ipc/types';
import { repoStore } from './repo';
import { attempt } from './toast';

export const AREAS: Area[] = ['conflict', 'staged', 'unstaged', 'untracked'];

/** A change in a specific list. Same path may be in `staged` and `unstaged`. */
export interface Item {
  area: Area;
  change: Change;
}

export const keyOf = (area: Area, path: string) => `${area}:${path}`;

/** Paths an action must touch. A staged rename also needs its source path. */
const pathsOf = (items: Item[]) =>
  items.flatMap(({ area, change }) => (area === 'staged' && change.orig ? [change.path, change.orig] : [change.path]));

/**
 * Working tree status + selection.
 * `cur` = the file shown in the main area; `picked` = multi-selection (keys).
 */
function createStatusStore() {
  const [status, setStatus] = createSignal<Status | null>(null);
  const [cur, setCur] = createSignal<Item | null>(null);
  const [picked, setPicked] = createSignal<Set<string>>(new Set());
  const [busy, setBusy] = createSignal(false);

  const repoId = () => repoStore.repo()?.id;

  const lists = createMemo<Record<Area, Change[]>>(() => {
    const s = status();
    return {
      conflict: s?.conflicts ?? [],
      staged: s?.staged ?? [],
      unstaged: s?.unstaged ?? [],
      untracked: s?.untracked ?? [],
    };
  });
  const total = createMemo(() => AREAS.reduce((n, a) => n + lists()[a].length, 0));

  // One load at a time; a request during a load schedules exactly one more.
  let loading = false;
  let again = false;
  async function load() {
    const id = repoId();
    if (id === undefined) return;
    if (loading) {
      again = true;
      return;
    }
    loading = true;
    await attempt(async () => {
      const s = await statusLoad(id);
      if (repoId() === id) setStatus(s);
    });
    loading = false;
    if (again) {
      again = false;
      void load();
    }
  }

  // Drop selection entries that no longer exist after a reload.
  createEffect(
    on(lists, (l) => {
      const exists = (a: Area, p: string) => l[a].some((c) => c.path === p);
      const c = cur();
      if (c && !exists(c.area, c.change.path)) {
        // Same file moved lists (e.g. just staged): follow it.
        const moved = AREAS.map((a) => ({ a, ch: l[a].find((x) => x.path === c.change.path) })).find((x) => x.ch);
        setCur(moved ? { area: moved.a, change: moved.ch! } : null);
      }
      setPicked((s) => new Set([...s].filter((k) => exists(k.split(':')[0] as Area, k.slice(k.indexOf(':') + 1)))));
    }),
  );

  // New repo: reset and load.
  createEffect(
    on(repoId, () => {
      batch(() => {
        setStatus(null);
        setCur(null);
        setPicked(new Set<string>());
      });
      void load();
    }),
  );

  /** Items the user acts on: the multi-selection, or else the current file. */
  function selection(): Item[] {
    const keys = picked();
    if (keys.size === 0) return cur() ? [cur()!] : [];
    const l = lists();
    return AREAS.flatMap((area) => l[area].filter((c) => keys.has(keyOf(area, c.path))).map((change) => ({ area, change })));
  }

  async function act(job: (id: number) => Promise<unknown>) {
    const id = repoId();
    if (id === undefined) return false;
    setBusy(true);
    const ok = await attempt(() => job(id));
    setBusy(false);
    setPicked(new Set<string>());
    await load();
    return ok;
  }

  return {
    status,
    lists,
    total,
    cur,
    setCur,
    picked,
    setPicked,
    busy,
    load,
    selection,
    stage: (items: Item[]) => act((id) => stage(id, pathsOf(items))),
    unstage: (items: Item[]) => act((id) => unstage(id, pathsOf(items))),
    /** Caller confirms first: this loses work. */
    discard: async (items: Item[]) => {
      const untracked = items.filter((i) => i.area === 'untracked');
      const tracked = items.filter((i) => i.area === 'unstaged');
      return act(async (id) => {
        if (tracked.length) await discard(id, 'unstaged', pathsOf(tracked));
        if (untracked.length) await discard(id, 'untracked', pathsOf(untracked));
      });
    },
  };
}

export const statusStore = createRoot(createStatusStore);
