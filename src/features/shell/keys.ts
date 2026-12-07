import { onCleanup, onMount } from 'solid-js';
import { commands, matches } from '../../stores/commands';
import { fromTerminal } from '../../ui/keys';

/** Keys the terminal leaves to the app; everything else belongs to the shell. */
const TERM_KEYS = new Set(['Mod+`', 'Mod+Shift+`', 'Mod+Shift+P']);

/** App-wide shortcuts from the command registry. Call once from the root component. */
export function useShortcuts() {
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const cmd = commands().find((c) => c.key && matches(e, c.key));
    if (!cmd) return;
    if (fromTerminal(e) && !TERM_KEYS.has(cmd.key!)) return;
    e.preventDefault();
    cmd.run();
  };
  onMount(() => window.addEventListener('keydown', onKey));
  onCleanup(() => window.removeEventListener('keydown', onKey));
}
