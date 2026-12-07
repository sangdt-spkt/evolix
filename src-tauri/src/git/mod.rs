//! Git access. Porcelain operations go through the `git` CLI (`cli`).
//! Worktree browsing reads the disk directly (`tree`).

pub mod blob;
pub mod branch;
pub mod cli;
pub mod commit;
pub mod graph;
pub mod log;
pub mod op;
pub mod remote;
pub mod repo;
pub mod stage;
pub mod status;
pub mod tree;

pub use cli::Git;
