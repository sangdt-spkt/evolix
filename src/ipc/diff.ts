import { call } from './core';
import type { Area, DiffOpts, FileDiff, HunkAction } from './types';

/** u32::MAX on the Rust side: show the whole file. */
export const FULL_CTX = 4294967295;

export const diffFile = (repoId: number, area: Area, path: string, orig: string | null, opts: DiffOpts) =>
  call<FileDiff>('diff_file', { repoId, area, path, orig, opts });

export const diffHunk = (
  repoId: number,
  area: Area,
  path: string,
  orig: string | null,
  opts: DiffOpts,
  hunk: number,
  action: HunkAction,
) => call<void>('diff_hunk', { repoId, area, path, orig, opts, hunk, action });
