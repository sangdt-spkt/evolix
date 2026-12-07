import { call } from './core';
import type { FileHit } from './types';

/** Fuzzy file search. `fresh` re-lists the repo's files first (pass it when the palette opens). */
export const filesFind = (repoId: number, query: string, limit: number, fresh: boolean) =>
  call<FileHit[]>('files_find', { repoId, query, limit, fresh });
