import { branchCreate } from '../../ipc/branch';
import { checkoutCommit, cherryPick, reset, revert } from '../../ipc/commit';
import type { Commit, ResetMode } from '../../ipc/types';
import { branchStore } from '../../stores/branches';
import { logStore } from '../../stores/log';
import { repoStore } from '../../stores/repo';
import { statusStore } from '../../stores/status';
import { attempt, notify } from '../../stores/toast';
import { confirm, prompt } from '../../ui/Dialog';
import type { MenuEntry } from '../../ui/Menu';

/** The bits of a commit the actions need (works for a log row or commit details). */
type Target = Pick<Commit, 'oid' | 'parents'> & { short: string; subject: string };

/** Run a git action, then refresh everything it may have moved. */
async function act(job: (id: number) => Promise<unknown>, done: string) {
  const id = repoStore.id();
  if (id === undefined) return;
  const ok = await attempt(() => job(id));
  // Even a failed cherry-pick/revert can leave conflicts behind: refresh anyway.
  void statusStore.load();
  void repoStore.refreshHead();
  void branchStore.load();
  logStore.invalidate();
  if (ok) notify(done);
}

export async function checkout(c: Target) {
  const ok = await confirm({
    title: `Check out ${c.short}?`,
    msg: 'HEAD will be detached. Create a branch if you want to commit from here.',
    ok: 'Check out',
  });
  if (ok) await act((id) => checkoutCommit(id, c.oid), `Checked out ${c.short}`);
}

export async function newBranch(c: Target) {
  const r = await prompt({ title: `New branch at ${c.short}`, ok: 'Create', check: { label: 'Switch to it', value: true } });
  if (r) await act((id) => branchCreate(id, r.value, c.oid, r.checked), `Created ${r.value}`);
}

export async function pick(c: Target) {
  const ok = await confirm({ title: `Cherry-pick ${c.short}?`, msg: c.subject, ok: 'Cherry-pick' });
  if (ok) await act((id) => cherryPick(id, c.oid), `Cherry-picked ${c.short}`);
}

export async function undo(c: Target) {
  const ok = await confirm({ title: `Revert ${c.short}?`, msg: `Creates a new commit that undoes: ${c.subject}`, ok: 'Revert' });
  if (ok) await act((id) => revert(id, c.oid), `Reverted ${c.short}`);
}

const RESET_MSG: Record<ResetMode, string> = {
  soft: 'Moves the branch; keeps your changes staged.',
  mixed: 'Moves the branch; keeps your changes, unstaged.',
  hard: 'Moves the branch and DISCARDS all uncommitted changes. This cannot be undone.',
};

export async function resetTo(c: Target, mode: ResetMode) {
  const branch = repoStore.repo()?.head.branch ?? 'HEAD';
  const ok = await confirm({
    title: `Reset ${branch} to ${c.short} (${mode})?`,
    msg: RESET_MSG[mode],
    ok: 'Reset',
    danger: mode === 'hard',
  });
  if (ok) await act((id) => reset(id, c.oid, mode), `Reset to ${c.short}`);
}

/** Context menu entries for a commit. */
export function commitMenu(c: Target): MenuEntry[] {
  return [
    { label: 'Check out (detached)', run: () => void checkout(c) },
    { label: 'New branch here…', run: () => void newBranch(c) },
    null,
    { label: 'Cherry-pick', run: () => void pick(c) },
    { label: 'Revert', run: () => void undo(c) },
    null,
    { label: 'Reset soft', run: () => void resetTo(c, 'soft') },
    { label: 'Reset mixed', run: () => void resetTo(c, 'mixed') },
    { label: 'Reset hard…', danger: true, run: () => void resetTo(c, 'hard') },
    null,
    { label: 'Copy hash', run: () => void navigator.clipboard.writeText(c.oid) },
    { label: 'Copy subject', run: () => void navigator.clipboard.writeText(c.subject) },
  ];
}
