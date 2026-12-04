import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { call } from './core';
import type { Area, RepoChanged, Status } from './types';

export const statusLoad = (repoId: number) => call<Status>('status_load', { repoId });
export const stage = (repoId: number, paths: string[]) => call<void>('stage', { repoId, paths });
export const unstage = (repoId: number, paths: string[]) => call<void>('unstage', { repoId, paths });
/** Tracked: restore worktree from index. Untracked: delete the files. */
export const discard = (repoId: number, area: Area, paths: string[]) =>
  call<void>('discard', { repoId, area, paths });

/** Watcher events (debounced in Rust). */
export const onRepoChanged = (fn: (e: RepoChanged) => void): Promise<UnlistenFn> =>
  listen<RepoChanged>('repo://changed', (e) => fn(e.payload));
