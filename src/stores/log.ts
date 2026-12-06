import { batch, createEffect, createRoot, createSignal, on } from 'solid-js';
import { FULL_CTX } from '../ipc/diff';
import { commitInfo, diffCommitFile, logPage } from '../ipc/log';
import type { Commit, CommitFile, CommitInfo, FileDiff } from '../ipc/types';
import { repoStore } from './repo';
import { attempt } from './toast';
import { ui } from './ui';

const PAGE = 400;

/**
 * History: paged commit list (graph computed in Rust), the selected commit's
 * details, and the diff of one of its files. Loads only while History is open.
 */
function createLogStore() {
  const [commits, setCommits] = createSignal<Commit[]>([]);
  const [more, setMore] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [ms, setMs] = createSignal(0);
  const [sel, setSel] = createSignal<string | null>(null);
  const [info, setInfo] = createSignal<CommitInfo | null>(null);
  const [file, setFile] = createSignal<CommitFile | null>(null);
  const [diff, setDiff] = createSignal<FileDiff | null>(null);
  const [diffLoading, setDiffLoading] = createSignal(false);

  const repoId = repoStore.id;
  let stale = true;
  let seq = 0;

  /** Load rows [0, count) fresh (graph lanes need every earlier row). */
  async function load(count = PAGE) {
    const id = repoId();
    if (id === undefined) return;
    const my = ++seq;
    setLoading(true);
    stale = false;
    await attempt(async () => {
      const page = await logPage(id, 0, count, ui.logAll);
      if (my !== seq) return;
      batch(() => {
        setCommits(page.commits);
        setMore(page.more);
        setMs(page.ms);
      });
    });
    if (my === seq) setLoading(false);
  }

  async function loadMore() {
    const id = repoId();
    if (id === undefined || loading() || !more()) return;
    const my = ++seq;
    setLoading(true);
    await attempt(async () => {
      const page = await logPage(id, commits().length, PAGE, ui.logAll);
      if (my !== seq) return;
      batch(() => {
        setCommits((c) => [...c, ...page.commits]);
        setMore(page.more);
      });
    });
    if (my === seq) setLoading(false);
  }

  /** History changed (commit, fetch, checkout…): reload now if visible, else on next open. */
  function invalidate() {
    stale = true;
    if (ui.view === 'history') void load(Math.max(PAGE, commits().length));
  }

  async function select(oid: string | null) {
    const id = repoId();
    if (oid === sel()) return;
    batch(() => {
      setSel(oid);
      setFile(null);
      setDiff(null);
    });
    setInfo(null);
    if (!oid || id === undefined) return;
    await attempt(async () => {
      const i = await commitInfo(id, oid);
      if (sel() === oid) setInfo(i);
    });
  }

  async function openFile(f: CommitFile | null) {
    setFile(f);
    await loadDiff();
  }

  let diffSeq = 0;
  async function loadDiff() {
    const id = repoId();
    const i = info();
    const f = file();
    const my = ++diffSeq;
    if (id === undefined || !i || !f) return setDiff(null);
    setDiffLoading(true);
    await attempt(async () => {
      const opts = { ctx: ui.diffFull ? FULL_CTX : 3, ignoreWs: ui.diffWs };
      const d = await diffCommitFile(id, i.oid, i.parents[0] ?? null, f.path, f.oldPath, opts);
      if (my === diffSeq) setDiff(d);
    });
    if (my === diffSeq) setDiffLoading(false);
  }

  // New repo: drop everything.
  createEffect(
    on(repoId, () => {
      batch(() => {
        setCommits([]);
        setMore(false);
        setSel(null);
        setInfo(null);
        setFile(null);
        setDiff(null);
      });
      stale = true;
      if (ui.view === 'history') void load();
    }),
  );
  // Open History (or flip "all branches"): load if needed.
  createEffect(
    on(
      () => [ui.view, ui.logAll] as const,
      ([view], prev) => {
        if (prev && prev[1] !== ui.logAll) stale = true;
        if (view === 'history' && stale) void load();
      },
    ),
  );
  createEffect(on(() => [ui.diffWs, ui.diffFull], () => void loadDiff(), { defer: true }));

  return {
    commits,
    more,
    loading,
    ms,
    sel,
    info,
    file,
    diff,
    diffLoading,
    load,
    loadMore,
    invalidate,
    select,
    openFile,
  };
}

export const logStore = createRoot(createLogStore);
