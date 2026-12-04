import { onCleanup, onMount } from 'solid-js';
import { repoStore } from '../../stores/repo';
import { toggleSidebar, toggleTerm } from '../../stores/ui';

type Bind = { key: string; run: () => void };

// Ctrl on Linux/Windows, Cmd on macOS.
const binds: Bind[] = [
  { key: 'b', run: toggleSidebar },
  { key: '`', run: toggleTerm },
  { key: 'o', run: () => void repoStore.pick() },
];

/** App-wide shortcuts. Call once from the root component. */
export function useShortcuts() {
  const onKey = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const bind = binds.find((b) => b.key === e.key.toLowerCase());
    if (!bind) return;
    e.preventDefault();
    bind.run();
  };
  onMount(() => window.addEventListener('keydown', onKey));
  onCleanup(() => window.removeEventListener('keydown', onKey));
}
