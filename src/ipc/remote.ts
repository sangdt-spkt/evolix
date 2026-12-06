import { Channel } from '@tauri-apps/api/core';
import { call } from './core';
import type { NetOp, Progress } from './types';

/** Fetch / pull / push; `onProgress` gets git's progress lines as they arrive. */
export function netRun(repoId: number, op: NetOp, onProgress: (p: Progress) => void) {
  const ch = new Channel<Progress>();
  ch.onmessage = onProgress;
  return call<void>('net_run', { repoId, op, onProgress: ch });
}

export const netCancel = (repoId: number) => call<void>('net_cancel', { repoId });
