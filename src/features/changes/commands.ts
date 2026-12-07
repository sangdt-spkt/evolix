import { commitStore } from '../../stores/commit';
import { register } from '../../stores/commands';
import { repoStore } from '../../stores/repo';
import { statusStore } from '../../stores/status';
import { setUi } from '../../stores/ui';
import { allOf, confirmDiscard } from './actions';

const has = (...areas: ('staged' | 'unstaged' | 'untracked')[]) => () =>
  repoStore.repo() !== null && areas.some((a) => statusStore.lists()[a].length > 0);

register([
  {
    id: 'changes.stageAll',
    title: 'Stage all changes',
    when: has('unstaged', 'untracked'),
    run: () => void statusStore.stage([...allOf('unstaged'), ...allOf('untracked')]),
  },
  { id: 'changes.unstageAll', title: 'Unstage all', when: has('staged'), run: () => void statusStore.unstage(allOf('staged')) },
  {
    id: 'changes.discardAll',
    title: 'Discard all unstaged changes…',
    when: has('unstaged', 'untracked'),
    run: () => void confirmDiscard([...allOf('unstaged'), ...allOf('untracked')]),
  },
  { id: 'changes.commit', title: 'Commit', when: () => commitStore.canCommit(), run: () => void commitStore.commit() },
  {
    id: 'changes.layout',
    title: 'Changes: toggle list / tree',
    when: () => repoStore.repo() !== null,
    run: () => setUi('changesMode', (m) => (m === 'list' ? 'tree' : 'list')),
  },
]);
