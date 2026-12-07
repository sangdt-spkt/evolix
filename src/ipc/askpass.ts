import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { call } from './core';

export type AskKind = 'text' | 'secret' | 'confirm' | 'info';

/** A credential prompt from git or ssh. `tag` = repo id of the job. */
export interface Ask {
  id: number;
  kind: AskKind;
  prompt: string;
  tag: number | null;
}

/** Answer prompt `id`; `null` cancels it. */
export const askpassReply = (id: number, value: string | null) => call<void>('askpass_reply', { id, value });

export const onAsk = (fn: (a: Ask) => void): Promise<UnlistenFn> =>
  listen<Ask>('askpass://ask', (e) => fn(e.payload));

/** Prompts closed by the app (their job ended). */
export const onAskClosed = (fn: (ids: number[]) => void): Promise<UnlistenFn> =>
  listen<number[]>('askpass://closed', (e) => fn(e.payload));
