import { createRoot, createSignal } from 'solid-js';

/**
 * App commands: the palette lists them and `useShortcuts` binds their keys.
 * Features register their own on import (`register([...])`).
 */
export interface Command {
  id: string;
  title: string;
  /** e.g. `Mod+Shift+P` (Mod = Ctrl, or Cmd on macOS). */
  key?: string;
  /** Hidden and unbound while this is false. */
  when?: () => boolean;
  run: () => void;
}

export const isMac = navigator.platform.toLowerCase().includes('mac');

const [all, setAll] = createRoot(() => createSignal<Command[]>([]));

export function register(cmds: Command[]) {
  const ids = new Set(cmds.map((c) => c.id));
  setAll((l) => [...l.filter((c) => !ids.has(c.id)), ...cmds]);
}

/** Commands usable right now. */
export const commands = () => all().filter((c) => !c.when || c.when());

/** `Mod+Shift+P` → `Ctrl+Shift+P` / `⌘⇧P`. */
export function keyLabel(key: string) {
  if (!isMac) return key.replace('Mod', 'Ctrl');
  const sym: Record<string, string> = { Mod: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃' };
  return key
    .split('+')
    .map((k) => sym[k] ?? k)
    .join('');
}

/** Does a keydown match `key`? Letters compare by physical key so Shift / layouts don't matter. */
export function matches(e: KeyboardEvent, key: string) {
  const parts = key.split('+');
  const main = parts[parts.length - 1];
  const want = new Set(parts.slice(0, -1));
  const mod = isMac ? e.metaKey : e.ctrlKey;
  if (want.has('Mod') !== mod || want.has('Shift') !== e.shiftKey || want.has('Alt') !== e.altKey) return false;
  if (!isMac && e.metaKey) return false;
  if (/^[A-Z]$/.test(main)) return e.code === `Key${main}`;
  if (/^[0-9]$/.test(main)) return e.code === `Digit${main}`;
  if (main === '`') return e.code === 'Backquote';
  if (main === ',') return e.code === 'Comma';
  return e.key === main;
}
