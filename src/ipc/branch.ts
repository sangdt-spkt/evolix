import { call } from './core';
import type { Branch, RefKind } from './types';

export const branchList = (repoId: number) => call<Branch[]>('branch_list', { repoId });

export const branchCheckout = (repoId: number, name: string, kind: RefKind) =>
  call<void>('branch_checkout', { repoId, name, kind });

export const branchCreate = (repoId: number, name: string, start: string | null, switchTo: boolean) =>
  call<void>('branch_create', { repoId, name, start, switch: switchTo });

export const branchRename = (repoId: number, old: string, next: string) =>
  call<void>('branch_rename', { repoId, old, new: next });

export const branchDelete = (repoId: number, name: string, force: boolean) =>
  call<void>('branch_delete', { repoId, name, force });
