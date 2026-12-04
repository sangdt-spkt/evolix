import { call } from './core';
import type { FileBlob, TreeEntry } from './types';

/** One directory level; `dir = ''` is the repo root. */
export const treeList = (repoId: number, dir: string) => call<TreeEntry[]>('tree_list', { repoId, dir });

export const fileRead = (repoId: number, path: string) => call<FileBlob>('file_read', { repoId, path });
