import { createEffect, createMemo, createRoot, createSignal, on } from 'solid-js';
import { conflictSave, conflictTake, opAct, opCherryPick, opMerge, opRebase, opRevert } from '../ipc/op';
import type { OpAction, OpKind, OpState, Outcome, Side } from '../ipc/types';
import { branchStore } from './branches';
import { commitStore } from './commit';
import { logStore } from './log';
import { repoStore } from './repo';
import { statusStore } from './status';
import { attempt, notify } from './toast';
import { setView } from './ui';

export const VERB: Record<OpKind, string> = {
  merge: 'Merge',
  rebase: 'Rebase',
  cherryPick: 'Cherry-pick',
  revert: 'Revert',
};

/**
 * Merge / rebase / cherry-pick / revert: start one, follow the one in
 * progress (read with status), continue / skip / abort, resolve files.
 */
function createOpStore() {
  const op = createMemo<OpState | null>(() => statusStore.status()?.op ?? null, null, {
    equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const conflicts = () => statusStore.lists().conflict;
  const [busy, setBusy] = createSignal(false);
  /** Select the first conflict once the status shows it. */
  let focus = false;

  function refresh() {
    void statusStore.load();
    void repoStore.refreshHead();
    void branchStore.load();
    logStore.invalidate();
  }

  /** Run a step that may stop on conflicts; refresh either way. */
  async function run(job: (id: number) => Promise<Outcome>, done: string) {
    const id = repoStore.id();
    if (id === undefined || busy()) return null;
    setBusy(true);
    let out = null as Outcome | null;
    await attempt(async () => {
      out = await job(id);
    });
    setBusy(false);
    refresh();
    if (out === 'conflict') {
      notify('Stopped on conflicts. Resolve them, then Continue.');
      focus = true;
      setView('changes');
    } else if (out === 'done') {
      notify(done);
    }
    return out;
  }

  createEffect(
    on(conflicts, (list) => {
      if (!focus || !list.length) return;
      focus = false;
      statusStore.setPicked(new Set<string>());
      statusStore.setCur({ area: 'conflict', change: list[0] });
    }),
  );

  // The commit box shows the prepared message while an operation waits for it.
  let prefilled: string | null = null;
  createEffect(
    on(op, (o) => {
      if (o?.msg && o.kind !== 'rebase' && !commitStore.msg()) {
        commitStore.setMsg(o.msg);
        prefilled = o.msg;
      } else if (!o && prefilled !== null) {
        if (commitStore.msg() === prefilled) commitStore.setMsg('');
        prefilled = null;
      }
    }),
  );

  const merge = (rev: string) => run((id) => opMerge(id, rev), `Merged ${rev}`);
  const rebase = (rev: string) => run((id) => opRebase(id, rev), `Rebased onto ${rev}`);
  const pick = (oid: string, short: string) => run((id) => opCherryPick(id, oid), `Cherry-picked ${short}`);
  const revert = (oid: string, short: string) => run((id) => opRevert(id, oid), `Reverted ${short}`);

  /** Continue / skip / abort the operation in progress (abort is confirmed by the caller). */
  async function act(action: OpAction) {
    const o = op();
    if (!o) return;
    const msg = action === 'continue' && o.kind !== 'rebase' ? commitStore.msg().trim() || null : null;
    const done = { continue: `${VERB[o.kind]} finished`, skip: 'Skipped', abort: `${VERB[o.kind]} aborted` }[action];
    const out = await run((id) => opAct(id, o.kind, action, msg), done);
    if (out === 'done' && action !== 'skip' && o.kind !== 'rebase') {
      commitStore.setMsg('');
      prefilled = null;
    }
  }

  /** Resolve whole files with one side. */
  async function take(paths: string[], side: Side) {
    const id = repoStore.id();
    if (id === undefined) return;
    await attempt(() => conflictTake(id, paths, side));
    await statusStore.load();
  }

  /** Save a resolved file, then move on to the next conflict. */
  async function save(path: string, text: string) {
    const id = repoStore.id();
    if (id === undefined) return false;
    const next = conflicts().find((c) => c.path !== path);
    const ok = await attempt(() => conflictSave(id, path, text));
    if (!ok) return false;
    if (next) statusStore.setCur({ area: 'conflict', change: next });
    notify(`Resolved ${path}`);
    await statusStore.load();
    return true;
  }

  return { op, conflicts, busy, merge, rebase, pick, revert, act, take, save };
}

export const opStore = createRoot(createOpStore);
