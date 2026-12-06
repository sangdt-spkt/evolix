import { onRepoChanged } from '../ipc/status';
import { branchStore } from './branches';
import { fileStore } from './files';
import { logStore } from './log';
import { repoStore } from './repo';
import { statusStore } from './status';
import { ui } from './ui';

/**
 * Route watcher events to the stores that care. Call once at startup.
 * Rust already debounces, so each event is one burst of fs activity.
 */
export async function startSync() {
  const stop = await onRepoChanged(({ repoId, kinds }) => {
    if (repoStore.repo()?.id !== repoId) return;
    const has = (k: (typeof kinds)[number]) => kinds.includes(k);

    if (has('worktree') || has('index') || has('op') || has('head')) void statusStore.load();
    // A commit moves the current branch (refs) without touching .git/HEAD.
    if (has('head') || has('refs')) {
      void repoStore.refreshHead(); // branch list follows HEAD
      logStore.invalidate();
    }
    if (has('refs')) void branchStore.load();
    if (has('worktree') && ui.sidebar) void fileStore.refresh();
  });

  // Focus may follow changes the watcher can't see (e.g. a network drive).
  const onFocus = () => {
    void repoStore.refreshHead();
    void statusStore.load();
  };
  window.addEventListener('focus', onFocus);

  return () => {
    stop();
    window.removeEventListener('focus', onFocus);
  };
}
