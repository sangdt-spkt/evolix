import { batch, createEffect, createRoot, createSignal, on } from 'solid-js';
import { commitCreate, commitHeadMessage } from '../ipc/commit';
import { repoStore } from './repo';
import { statusStore } from './status';
import { attempt, notify } from './toast';

/** Commit box state: draft message, amend / sign-off flags. */
function createCommitStore() {
  const [msg, setMsg] = createSignal('');
  const [amend, setAmendFlag] = createSignal(false);
  const [signoff, setSignoff] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  /** Draft typed before turning amend on, restored when it is turned off. */
  let draft = '';

  createEffect(
    on(repoStore.id, () =>
      batch(() => {
        setMsg('');
        setAmendFlag(false);
      }),
    ),
  );

  /** Amend: prefill with HEAD's message (the draft is kept aside). */
  async function setAmend(on: boolean) {
    const id = repoStore.id();
    if (id === undefined) return;
    setAmendFlag(on);
    if (on) {
      draft = msg();
      const head = await commitHeadMessage(id).catch(() => null);
      if (amend() && head) setMsg(head);
    } else {
      setMsg(draft);
    }
  }

  const canCommit = () => !busy() && msg().trim() !== '' && (amend() || statusStore.lists().staged.length > 0);

  async function commit() {
    const id = repoStore.id();
    if (id === undefined || !canCommit()) return;
    setBusy(true);
    let short = '';
    const ok = await attempt(async () => {
      short = await commitCreate(id, msg(), amend(), signoff());
    });
    setBusy(false);
    if (!ok) return;
    batch(() => {
      setMsg('');
      setAmendFlag(false);
    });
    draft = '';
    notify(`Committed ${short}`);
    void statusStore.load();
    void repoStore.refreshHead();
  }

  return { msg, setMsg, amend, setAmend, signoff, setSignoff, busy, canCommit, commit };
}

export const commitStore = createRoot(createCommitStore);
