//! Types sent over IPC. Keep in sync with `src/ipc/types.ts` (camelCase).

mod branch;
mod diff;
mod repo;
mod stat;
mod tree;

pub use branch::{Branch, RefKind};
pub use diff::{DiffLine, DiffOpts, FileDiff, Hunk, HunkAction, LineKind};
pub use repo::{Head, RecentRepo, RepoInfo};
pub use stat::{Area, Change, Status};
pub use tree::{FileBlob, TreeEntry};
