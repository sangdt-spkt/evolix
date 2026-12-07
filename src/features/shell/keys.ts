import { onCleanup, onMount } from 'solid-js';
import { repoStore } from '../../stores/repo';
import { termStore } from '../../stores/term';
import { toggleSidebar } from '../../stores/ui';
import { fromTerminal } from '../../ui/keys';

type Bind = { key: string; run: () => void };

// Ctrl on Linux/Windows, Cmd on macOS.
const binds: Bind[] = [
  { key: 'b', run: toggleSidebar },
  { key: '`', run: termStore.toggle },
  { key: 'o', run: () => void repoStore.pick() },
];

/** App-wide shortcuts. Call once from the root component. */
export function useShortcuts() {
  const onKey = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const bind = binds.find((b) => b.key === e.key.toLowerCase());
    if (!bind) return;
    // In the terminal only Ctrl+` is ours; Ctrl+B / Ctrl+O belong to the shell.
    if (fromTerminal(e) && bind.key !== '`') return;
    e.preventDefault();
    bind.run();
  };
  onMount(() => window.addEventListener('keydown', onKey));
  onCleanup(() => window.removeEventListener('keydown', onKey));
}
