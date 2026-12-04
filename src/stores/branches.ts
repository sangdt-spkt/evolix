import { createEffect, createMemo, createRoot, createSignal, on } from 'solid-js';
import { branchCheckout, branchCreate, branchDelete, branchList, branchRename } from '../ipc/branch';
import type { Branch } from '../ipc/types';
import { repoStore } from './repo';
import { attempt, notify } from './toast';

/** Branches and tags of the open repo. Reloads when the repo or HEAD changes. */
function createBranchStore() {
  const [list, setList] = createSignal<Branch[]>([]);
  const [busy, setBusy] = createSignal(false);

  const repoId = repoStore.id;
  const local = createMemo(() => list().filter((b) => b.kind === 'local'));
  const tags = createMemo(() => list().filter((b) => b.kind === 'tag'));
  /** Remote branches grouped by remote name: `{ origin: [...] }`. */
  const remotes = createMemo(() => {
    const map = new Map<string, Branch[]>();
    for (const b of list()) {
      if (b.kind !== 'remote') continue;
      const remote = b.name.slice(0, b.name.indexOf('/'));
      map.set(remote, [...(map.get(remote) ?? []), b]);
    }
    return [...map.entries()];
  });

  async function load() {
    const id = repoId();
    if (id === undefined) return setList([]);
    await attempt(async () => {
      const next = await branchList(id);
      if (repoId() === id) setList(next);
    });
  }

  // Reload on repo switch and whenever HEAD moves (checkout from the terminal, etc.).
  const headKey = createMemo(() => {
    const h = repoStore.repo()?.head;
    return `${repoId()}|${h?.branch}|${h?.oid}`;
  });
  createEffect(on(headKey, load));

  /** Run a mutation, then refresh HEAD (which triggers a reload). */
  async function mutate(job: (id: number) => Promise<unknown>, done?: string) {
    const id = repoId();
    if (id === undefined || busy()) return false;
    setBusy(true);
    const ok = await attempt(() => job(id));
    setBusy(false);
    await repoStore.refreshHead();
    await load();
    if (ok && done) notify(done);
    return ok;
  }

  return {
    list,
    local,
    remotes,
    tags,
    busy,
    load,
    checkout: (b: Branch) => mutate((id) => branchCheckout(id, b.name, b.kind), `Switched to ${b.name}`),
    create: (name: string, start: string | null, switchTo: boolean) =>
      mutate((id) => branchCreate(id, name, start, switchTo), `Created ${name}`),
    rename: (old: string, next: string) => mutate((id) => branchRename(id, old, next), `Renamed to ${next}`),
    remove: (name: string, force: boolean) => mutate((id) => branchDelete(id, name, force), `Deleted ${name}`),
  };
}

export const branchStore = createRoot(createBranchStore);
