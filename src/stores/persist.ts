import { createEffect } from 'solid-js';
import { createStore, type SetStoreFunction, type Store } from 'solid-js/store';

/** A store saved to localStorage under `key`. Unknown/old fields fall back to `init`. */
export function persisted<T extends object>(key: string, init: T): [Store<T>, SetStoreFunction<T>] {
  let saved: Partial<T> = {};
  try {
    saved = JSON.parse(localStorage.getItem(key) ?? '{}');
  } catch {
    // corrupt value: start from defaults
  }
  const [state, setState] = createStore<T>({ ...init, ...saved });
  createEffect(() => localStorage.setItem(key, JSON.stringify(state)));
  return [state, setState];
}
