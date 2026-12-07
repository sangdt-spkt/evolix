import type { Branch } from '../../ipc/types';
import { branchStore } from '../../stores/branches';
import { register } from '../../stores/commands';
import { paletteStore, type PickItem } from '../../stores/palette';
import { repoStore } from '../../stores/repo';
import { mergeBranch, newBranch, rebaseOnto } from './actions';

const hasRepo = () => repoStore.repo() !== null;
const cur = () => repoStore.repo()?.head.branch ?? 'HEAD';

/** Branches other than HEAD as picker items: local first, then remotes, then tags. */
function items(run: (b: Branch) => void, withTags = true): PickItem[] {
  const kinds = { local: 'branch', remote: 'remote', tag: 'tag' } as const;
  return branchStore
    .list()
    .filter((b) => !b.head && (withTags || b.kind !== 'tag'))
    .map((b) => ({ label: b.name, detail: `${kinds[b.kind]} · ${b.subject}`, run: () => run(b) }));
}

register([
  {
    id: 'branch.checkout',
    title: 'Checkout branch…',
    when: hasRepo,
    run: () => paletteStore.pick('Branch or tag to check out', items((b) => void branchStore.checkout(b))),
  },
  { id: 'branch.new', title: 'New branch…', when: hasRepo, run: () => void newBranch(null) },
  {
    id: 'branch.merge',
    title: 'Merge branch into current…',
    when: hasRepo,
    run: () => paletteStore.pick(`Merge into ${cur()}`, items((b) => void mergeBranch(b.name, cur()))),
  },
  {
    id: 'branch.rebase',
    title: 'Rebase current onto…',
    when: hasRepo,
    run: () => paletteStore.pick(`Rebase ${cur()} onto`, items((b) => void rebaseOnto(b.name, cur()))),
  },
]);
