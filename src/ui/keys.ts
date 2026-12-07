/** True when a key event comes from inside the terminal (it owns its keys). */
export const fromTerminal = (e: KeyboardEvent) => e.target instanceof Element && e.target.closest('.xterm') !== null;
