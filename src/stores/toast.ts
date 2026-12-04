import { createRoot, createSignal } from 'solid-js';
import { toError } from '../ipc/core';

export type ToastKind = 'info' | 'error';
export interface Toast {
  id: number;
  kind: ToastKind;
  msg: string;
}

const LIFE_MS = { info: 3000, error: 8000 };

export const toastStore = createRoot(() => {
  const [list, setList] = createSignal<Toast[]>([]);
  let next = 0;

  const dismiss = (id: number) => setList((l) => l.filter((t) => t.id !== id));

  const push = (msg: string, kind: ToastKind = 'info') => {
    const id = ++next;
    setList((l) => [...l.slice(-3), { id, kind, msg }]);
    setTimeout(() => dismiss(id), LIFE_MS[kind]);
  };

  return { list, push, dismiss };
});

export const notify = (msg: string) => toastStore.push(msg, 'info');
export const notifyError = (e: unknown) => toastStore.push(toError(e).msg, 'error');

/** Run an action; show its error as a toast. Resolves to false on failure. */
export async function attempt(job: () => Promise<unknown>): Promise<boolean> {
  try {
    await job();
    return true;
  } catch (e) {
    notifyError(e);
    return false;
  }
}
