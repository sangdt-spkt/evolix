import { call } from './core';
import type { CommitInfo, DiffOpts, FileDiff, LogPage } from './types';

export const logPage = (repoId: number, skip: number, limit: number, all: boolean) =>
  call<LogPage>('log_page', { repoId, skip, limit, all });

export const commitInfo = (repoId: number, oid: string) => call<CommitInfo>('commit_info', { repoId, oid });

export const diffCommitFile = (
  repoId: number,
  oid: string,
  parent: string | null,
  path: string,
  orig: string | null,
  opts: DiffOpts,
) => call<FileDiff>('diff_commit_file', { repoId, oid, parent, path, orig, opts });
