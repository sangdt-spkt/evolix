import { createEffect, createRoot, createSignal, on } from 'solid-js';
import { diffFile, diffHunk, FULL_CTX } from '../ipc/diff';
import type { DiffOpts, FileDiff, HunkAction } from '../ipc/types';
import { repoStore } from './repo';
import { statusStore, type Item } from './status';
import { attempt } from './toast';
import { ui } from './ui';

/** Diff of the file selected in the Changes panel. */
function createDiffStore() {
  const [diff, setDiff] = createSignal<FileDiff | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [busy, setBusy] = createSignal(false);

  const opts = (): DiffOpts => ({ ctx: ui.diffFull ? FULL_CTX : 3, ignoreWs: ui.diffWs });
  let seq = 0;

  async function load(item: Item | null, keep = false) {
    const id = repoStore.repo()?.id;
    const my = ++seq;
    if (!item || id === undefined || item.area === 'conflict') {
      setDiff(null);
      return;
    }
    // Same file refreshing: keep showing the old diff instead of a spinner.
    if (!keep) setLoading(true);
    await attempt(async () => {
      const d = await diffFile(id, item.area, item.change.path, item.change.orig, opts());
      if (my === seq) setDiff(d);
    });
    if (my === seq) setLoading(false);
  }

  // Reload on: selection change, option change, or a status refresh
  // (the file's content may have changed on disk or in the index).
  createEffect(
    on(
      () => [statusStore.cur(), ui.diffWs, ui.diffFull] as const,
      ([cur], prev) => {
        const same = prev?.[0]?.area === cur?.area && prev?.[0]?.change.path === cur?.change.path;
        void load(cur, same);
      },
    ),
  );
  createEffect(on(statusStore.status, () => void load(statusStore.cur(), true), { defer: true }));

  async function hunk(idx: number, action: HunkAction) {
    const id = repoStore.repo()?.id;
    const cur = statusStore.cur();
    if (id === undefined || !cur || busy()) return;
    setBusy(true);
    await attempt(() => diffHunk(id, cur.area, cur.change.path, cur.change.orig, opts(), idx, action));
    setBusy(false);
    await statusStore.load(); // triggers a diff reload
  }

  return { diff, loading, busy, hunk };
}

export const diffStore = createRoot(createDiffStore);
