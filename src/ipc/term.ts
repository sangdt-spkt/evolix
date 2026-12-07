import { Channel } from '@tauri-apps/api/core';
import { call } from './core';

/**
 * Start a shell (`shell` overrides the default) in a PTY at the repo root (home when `repoId` is null).
 * Output arrives as raw bytes; `onExit` fires once with the exit code.
 */
export function termOpen(
  repoId: number | null,
  shell: string | null,
  cols: number,
  rows: number,
  onData: (bytes: Uint8Array) => void,
  onExit: (code: number | null) => void,
): Promise<number> {
  const data = new Channel<ArrayBuffer>();
  data.onmessage = (b) => onData(new Uint8Array(b));
  const exit = new Channel<number | null>();
  exit.onmessage = onExit;
  return call('term_open', { repoId, shell, cols, rows, onData: data, onExit: exit });
}

export const termWrite = (id: number, data: string) => call<void>('term_write', { id, data });
export const termResize = (id: number, cols: number, rows: number) => call<void>('term_resize', { id, cols, rows });
export const termClose = (id: number) => call<void>('term_close', { id });
