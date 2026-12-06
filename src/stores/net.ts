import { batch, createRoot, createSignal } from 'solid-js';
import { toError } from '../ipc/core';
import { netCancel, netRun } from '../ipc/remote';
import type { NetOp, Progress } from '../ipc/types';
import { branchStore } from './branches';
import { repoStore } from './repo';
import { statusStore } from './status';
import { notify, notifyError } from './toast';

const DONE = { fetch: 'Fetched', pull: 'Pulled', push: 'Pushed' } as const;

/** Fetch / pull / push: one at a time per window, with progress and cancel. */
function createNetStore() {
  const [op, setOp] = createSignal<NetOp['kind'] | null>(null);
  const [progress, setProgress] = createSignal<Progress | null>(null);

  async function run(next: NetOp) {
    const id = repoStore.id();
    if (id === undefined || op()) return;
    batch(() => {
      setOp(next.kind);
      setProgress(null);
    });
    try {
      await netRun(id, next, setProgress);
      notify(DONE[next.kind]);
    } catch (e) {
      if (toError(e).msg !== 'canceled') notifyError(e);
    } finally {
      batch(() => {
        setOp(null);
        setProgress(null);
      });
      // Refs, HEAD and the worktree may all have moved.
      void branchStore.load();
      void repoStore.refreshHead();
      void statusStore.load();
    }
  }

  function cancel() {
    const id = repoStore.id();
    if (id !== undefined && op()) void netCancel(id);
  }

  return { op, progress, run, cancel };
}

export const netStore = createRoot(createNetStore);
