//! Types sent over IPC. Keep in sync with `src/ipc/types.ts` (camelCase).

mod branch;
mod diff;
mod log;
mod op;
mod repo;
mod stat;
mod tree;

pub use branch::{Branch, RefKind};
pub use diff::{DiffLine, DiffOpts, FileDiff, Hunk, HunkAction, LineKind};
pub use log::{
    Commit, CommitFile, CommitInfo, GraphRow, LogPage, Progress, RefLabel, RefLabelKind, ResetMode,
};
pub use op::{Chunk, ChunkKind, Merge3, OpAction, OpKind, OpState, Outcome, Side};
pub use repo::{Head, RecentRepo, RepoInfo};
pub use stat::{Area, Change, Status};
pub use tree::{FileBlob, FileHit, TreeEntry};
