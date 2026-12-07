import { call } from './core';
import type { Merge3, OpAction, OpKind, Outcome, Side } from './types';

export const opMerge = (repoId: number, rev: string) => call<Outcome>('op_merge', { repoId, rev });
export const opRebase = (repoId: number, rev: string) => call<Outcome>('op_rebase', { repoId, rev });
export const opCherryPick = (repoId: number, oid: string) => call<Outcome>('op_cherry_pick', { repoId, oid });
export const opRevert = (repoId: number, oid: string) => call<Outcome>('op_revert', { repoId, oid });

/** Continue / skip / abort. `msg` replaces the prepared message (not for rebase). */
export const opAct = (repoId: number, kind: OpKind, action: OpAction, msg: string | null) =>
  call<Outcome>('op_act', { repoId, kind, action, msg });

export const conflictLoad = (repoId: number, path: string) => call<Merge3>('conflict_load', { repoId, path });
/** Write the resolved text and `git add` it. */
export const conflictSave = (repoId: number, path: string, text: string) =>
  call<void>('conflict_save', { repoId, path, text });
/** Resolve whole files with one side (deletes them if that side deleted them). */
export const conflictTake = (repoId: number, paths: string[], side: Side) =>
  call<void>('conflict_take', { repoId, paths, side });
