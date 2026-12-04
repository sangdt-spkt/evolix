// IPC types. Keep in sync with src-tauri/src/model/*.rs (serde camelCase).

export interface AppError {
  code: 'not_repo' | 'git_missing' | 'git' | 'no_repo' | 'io' | 'other';
  msg: string;
}

export interface Head {
  branch: string | null;
  oid: string | null;
  detached: boolean;
}

export interface RepoInfo {
  id: number;
  root: string;
  name: string;
  head: Head;
}

export interface RecentRepo {
  root: string;
  name: string;
  openedAt: number;
}

export type RefKind = 'local' | 'remote' | 'tag';

export interface Branch {
  name: string;
  refname: string;
  kind: RefKind;
  oid: string;
  head: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
  gone: boolean;
  date: number;
  subject: string;
}

export interface TreeEntry {
  name: string;
  path: string;
  dir: boolean;
}

export interface FileBlob {
  path: string;
  size: number;
  binary: boolean;
  big: boolean;
  text: string | null;
}

export type Area = 'staged' | 'unstaged' | 'untracked' | 'conflict';

export interface Change {
  path: string;
  orig: string | null;
  /** M A D R C T U ? */
  code: string;
  xy: string | null;
}

export interface Status {
  branch: string | null;
  oid: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  staged: Change[];
  unstaged: Change[];
  untracked: Change[];
  conflicts: Change[];
  ms: number;
}

export type ChangeKind = 'worktree' | 'index' | 'head' | 'refs' | 'op';

export interface RepoChanged {
  repoId: number;
  kinds: ChangeKind[];
}
