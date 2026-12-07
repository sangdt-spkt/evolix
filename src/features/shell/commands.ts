import { register } from '../../stores/commands';
import { netStore } from '../../stores/net';
import { opStore, VERB } from '../../stores/op';
import { paletteStore } from '../../stores/palette';
import { repoStore } from '../../stores/repo';
import { statusStore } from '../../stores/status';
import { termStore } from '../../stores/term';
import { updateStore } from '../../stores/update';
import { setSettingsOpen, setUi, setView, toggleSidebar, toggleTheme, ui } from '../../stores/ui';
import { confirm } from '../../ui/Dialog';

const hasRepo = () => repoStore.repo() !== null;
const idle = () => hasRepo() && netStore.op() === null;
const inOp = () => opStore.op() !== null;

/** App-level commands (palette + shortcuts). Imported once by App. */
register([
  { id: 'palette.commands', title: 'Show all commands', key: 'Mod+Shift+P', run: paletteStore.commands },
  { id: 'palette.files', title: 'Go to file…', key: 'Mod+P', when: hasRepo, run: paletteStore.files },
  { id: 'settings', title: 'Settings', key: 'Mod+,', run: () => setSettingsOpen(true) },
  { id: 'repo.open', title: 'Open repository…', key: 'Mod+O', run: () => void repoStore.pick() },
  { id: 'repo.refresh', title: 'Refresh status', when: hasRepo, run: () => void statusStore.load() },
  { id: 'view.sidebar', title: 'Toggle sidebar', key: 'Mod+B', when: hasRepo, run: toggleSidebar },
  { id: 'view.changes', title: 'Show changes', key: 'Mod+1', when: hasRepo, run: () => setView('changes') },
  { id: 'view.history', title: 'Show history', key: 'Mod+2', when: hasRepo, run: () => setView('history') },
  { id: 'view.theme', title: 'Toggle light / dark theme', run: toggleTheme },
  { id: 'app.update', title: 'Check for updates', run: () => void updateStore.checkNow(true) },
  { id: 'term.toggle', title: 'Toggle terminal', key: 'Mod+`', when: hasRepo, run: termStore.toggle },
  { id: 'term.new', title: 'New terminal', key: 'Mod+Shift+`', when: hasRepo, run: () => termStore.add() },
  {
    id: 'diff.layout',
    title: 'Diff: toggle unified / split',
    when: hasRepo,
    run: () => setUi('diffMode', (m) => (m === 'unified' ? 'split' : 'unified')),
  },
  { id: 'diff.ws', title: 'Diff: toggle ignore whitespace', when: hasRepo, run: () => setUi('diffWs', (v) => !v) },
  { id: 'diff.full', title: 'Diff: toggle whole file', when: hasRepo, run: () => setUi('diffFull', (v) => !v) },
  { id: 'net.fetch', title: 'Fetch', when: idle, run: () => void netStore.run({ kind: 'fetch' }) },
  { id: 'net.pull', title: 'Pull', when: idle, run: () => void netStore.run({ kind: 'pull', rebase: ui.pullRebase }) },
  { id: 'net.push', title: 'Push', when: idle, run: () => void netStore.run({ kind: 'push', force: false }) },
  {
    id: 'op.continue',
    title: 'Continue merge / rebase / cherry-pick',
    when: () => inOp() && opStore.conflicts().length === 0,
    run: () => void opStore.act('continue'),
  },
  {
    id: 'op.abort',
    title: 'Abort merge / rebase / cherry-pick…',
    when: inOp,
    run: async () => {
      const o = opStore.op();
      if (o && (await confirm({ title: `Abort the ${VERB[o.kind].toLowerCase()}?`, ok: 'Abort', danger: true })))
        await opStore.act('abort');
    },
  },
]);
