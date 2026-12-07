import type { Branch } from '../../ipc/types';
import { branchStore } from '../../stores/branches';
import { opStore } from '../../stores/op';
import { confirm, prompt } from '../../ui/Dialog';

export async function mergeBranch(name: string, cur: string) {
  if (await confirm({ title: `Merge ${name} into ${cur}?`, ok: 'Merge' })) await opStore.merge(name);
}

export async function rebaseOnto(name: string, cur: string) {
  const ok = await confirm({
    title: `Rebase ${cur} onto ${name}?`,
    msg: `Replays the commits of ${cur} on top of ${name}. Their hashes change.`,
    ok: 'Rebase',
  });
  if (ok) await opStore.rebase(name);
}

export async function newBranch(start: string | null) {
  const res = await prompt({
    title: start ? `New branch from ${start}` : 'New branch',
    ok: 'Create',
    check: { label: 'Switch to the new branch', value: true },
  });
  if (res) await branchStore.create(res.value, start, res.checked);
}

export async function renameBranch(b: Branch) {
  const res = await prompt({ title: `Rename ${b.name}`, value: b.name, ok: 'Rename' });
  if (res && res.value !== b.name) await branchStore.rename(b.name, res.value);
}

export async function deleteBranch(b: Branch) {
  const res = await confirm({
    title: `Delete ${b.name}?`,
    msg: 'Git refuses to delete a branch that is not fully merged unless you force it.',
    ok: 'Delete',
    danger: true,
    check: { label: 'Force delete (lose unmerged commits)', value: false },
  });
  if (res) await branchStore.remove(b.name, res.checked);
}
