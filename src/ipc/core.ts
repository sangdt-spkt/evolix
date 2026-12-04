import { invoke } from '@tauri-apps/api/core';
import type { AppError } from './types';

/** Typed invoke. Rejects with an `AppError` ({ code, msg }). */
export async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw toError(e);
  }
}

export function toError(e: unknown): AppError {
  if (e && typeof e === 'object' && 'code' in e && 'msg' in e) return e as AppError;
  return { code: 'other', msg: e instanceof Error ? e.message : String(e) };
}

/** True when running inside the Tauri webview (false in a plain browser). */
export const inTauri = '__TAURI_INTERNALS__' in window;
