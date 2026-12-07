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
  op: OpState | null;
  ms: number;
}

export type OpKind = 'merge' | 'rebase' | 'cherryPick' | 'revert';
export type OpAction = 'continue' | 'skip' | 'abort';
/** `conflict`: stopped on conflicts, the operation is still in progress. */
export type Outcome = 'done' | 'conflict';
export type Side = 'ours' | 'theirs';

export interface OpState {
  kind: OpKind;
  /** Current branch, or the rebase target. */
  ours: string;
  /** Merged branch, or the commit being applied. */
  theirs: string;
  step: number | null;
  total: number | null;
  /** Prepared commit message (merge / pick / revert). */
  msg: string | null;
}

export type ChunkKind = 'ours' | 'theirs' | 'both' | 'conflict';

/** `[start, end)` line indices (0-based) in each text. */
export interface Chunk {
  kind: ChunkKind;
  base: [number, number];
  ours: [number, number];
  theirs: [number, number];
  result: [number, number];
}

/** A side is null when the file does not exist there. */
export interface Merge3 {
  path: string;
  base: string | null;
  ours: string | null;
  theirs: string | null;
  result: string;
  chunks: Chunk[];
  binary: boolean;
  big: boolean;
  crlf: boolean;
}

export type ChangeKind = 'worktree' | 'index' | 'head' | 'refs' | 'op';

export interface RepoChanged {
  repoId: number;
  kinds: ChangeKind[];
}

export type LineKind = 'ctx' | 'add' | 'del';

export interface DiffLine {
  kind: LineKind;
  old: number | null;
  new: number | null;
  text: string;
  /** Changed word ranges [from, to) in string indices. */
  words: [number, number][];
  noEol: boolean;
}

export interface Hunk {
  oldStart: number;
  oldLen: number;
  newStart: number;
  newLen: number;
  lines: DiffLine[];
}

export interface FileDiff {
  path: string;
  oldPath: string | null;
  binary: boolean;
  tooLarge: boolean;
  big: boolean;
  added: number;
  removed: number;
  oldTotal: number;
  newTotal: number;
  hunks: Hunk[];
  ms: number;
}

export interface DiffOpts {
  /** Context lines; FULL_CTX = whole file. */
  ctx: number;
  ignoreWs: boolean;
}

export type HunkAction = 'stage' | 'unstage' | 'discard';

export type RefLabelKind = 'head' | 'local' | 'remote' | 'tag';

export interface RefLabel {
  name: string;
  kind: RefLabelKind;
  current: boolean;
}

/** Lane drawing for one log row: `top` = top edge → middle, `bottom` = middle → bottom edge. */
export interface GraphRow {
  col: number;
  top: [number, number][];
  bottom: [number, number][];
  merge: boolean;
}

export interface Commit {
  oid: string;
  short: string;
  parents: string[];
  author: string;
  email: string;
  /** Unix seconds. */
  date: number;
  subject: string;
  refs: RefLabel[];
  graph: GraphRow;
}

export interface LogPage {
  commits: Commit[];
  more: boolean;
  ms: number;
}

export interface CommitFile {
  path: string;
  oldPath: string | null;
  code: 'A' | 'M' | 'D' | 'R' | 'C' | 'T';
  added: number | null;
  removed: number | null;
}

export interface CommitInfo {
  oid: string;
  parents: string[];
  author: string;
  email: string;
  date: number;
  committer: string;
  commitDate: number;
  message: string;
  files: CommitFile[];
}

export type ResetMode = 'soft' | 'mixed' | 'hard';

export type NetOp = { kind: 'fetch' } | { kind: 'pull'; rebase: boolean } | { kind: 'push'; force: boolean };

export interface Progress {
  phase: string;
  pct: number | null;
}

/** Quick-open match: `hits` are UTF-16 offsets of matched chars in `path`. */
export interface FileHit {
  path: string;
  hits: number[];
}
