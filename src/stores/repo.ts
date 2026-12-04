import { createMemo, createRoot, createSignal } from 'solid-js';
import { toError } from '../ipc/core';
import { pickDir, recentForget, recentList, repoClose, repoHead, repoOpen } from '../ipc/repo';
import type { RecentRepo, RepoInfo } from '../ipc/types';

/** The open repository, recent list and last error. */
function createRepoStore() {
  const [repo, setRepo] = createSignal<RepoInfo | null>(null);
  const [recent, setRecent] = createSignal<RecentRepo[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal<string | null>(null);
  /**
   * Id of the open repo. A memo, so it only notifies when the id really
   * changes — `repo()` itself changes on every HEAD refresh.
   */
  const id = createMemo(() => repo()?.id);

  async function run<T>(job: () => Promise<T>): Promise<T | undefined> {
    setErr(null);
    try {
      return await job();
    } catch (e) {
      setErr(toError(e).msg);
    }
  }

  async function open(path: string) {
    setBusy(true);
    const info = await run(() => repoOpen(path));
    setBusy(false);
    if (!info) return;
    const prev = repo();
    if (prev && prev.id !== info.id) void repoClose(prev.id);
    setRepo(info);
    void loadRecent();
  }

  async function pick() {
    const dir = await run(pickDir);
    if (dir) await open(dir);
  }

  async function close() {
    const cur = repo();
    if (!cur) return;
    setRepo(null);
    await run(() => repoClose(cur.id));
  }

  async function loadRecent() {
    const list = await run(recentList);
    if (list) setRecent(list);
  }

  async function forget(root: string) {
    const list = await run(() => recentForget(root));
    if (list) setRecent(list);
  }

  /** Cheap refresh of branch/commit, e.g. on window focus. */
  async function refreshHead() {
    const cur = repo();
    if (!cur) return;
    const head = await run(() => repoHead(cur.id));
    if (!head || repo()?.id !== cur.id) return;
    const h = cur.head;
    // Only notify when HEAD actually moved.
    if (h.branch !== head.branch || h.oid !== head.oid || h.detached !== head.detached) setRepo({ ...cur, head });
  }

  return { repo, id, recent, busy, err, setErr, open, pick, close, loadRecent, forget, refreshHead };
}

export const repoStore = createRoot(createRepoStore);
