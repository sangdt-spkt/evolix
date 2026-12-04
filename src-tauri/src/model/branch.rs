use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RefKind {
    Local,
    Remote,
    Tag,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    /// Display name: `main`, `origin/main`, `v1.0`.
    pub name: String,
    /// Full ref: `refs/heads/main`.
    pub refname: String,
    pub kind: RefKind,
    /// Short commit id.
    pub oid: String,
    /// Checked out in this worktree.
    pub head: bool,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    /// Upstream was deleted on the remote.
    pub gone: bool,
    /// Commit time, unix seconds.
    pub date: i64,
    pub subject: String,
}
