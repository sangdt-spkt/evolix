import { open } from '@tauri-apps/plugin-dialog';
import { call } from './core';
import type { Head, RecentRepo, RepoInfo } from './types';

export const repoOpen = (path: string) => call<RepoInfo>('repo_open', { path });
export const repoClose = (repoId: number) => call<void>('repo_close', { repoId });
export const repoHead = (repoId: number) => call<Head>('repo_head', { repoId });
export const recentList = () => call<RecentRepo[]>('recent_list');
export const recentForget = (root: string) => call<RecentRepo[]>('recent_forget', { root });

/** Native folder picker. Resolves to null when cancelled. */
export async function pickDir(): Promise<string | null> {
  const dir = await open({ directory: true, multiple: false, title: 'Open repository' });
  return typeof dir === 'string' ? dir : null;
}
