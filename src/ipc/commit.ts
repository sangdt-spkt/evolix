import { call } from './core';
import type { ResetMode } from './types';

/** Returns the new commit's short oid. */
export const commitCreate = (repoId: number, msg: string, amend: boolean, signoff: boolean) =>
  call<string>('commit_create', { repoId, msg, amend, signoff });

export const commitHeadMessage = (repoId: number) => call<string | null>('commit_head_message', { repoId });

export const cherryPick = (repoId: number, oid: string) => call<void>('commit_cherry_pick', { repoId, oid });
export const revert = (repoId: number, oid: string) => call<void>('commit_revert', { repoId, oid });
export const reset = (repoId: number, oid: string, mode: ResetMode) => call<void>('commit_reset', { repoId, oid, mode });
export const checkoutCommit = (repoId: number, oid: string) => call<void>('commit_checkout', { repoId, oid });
