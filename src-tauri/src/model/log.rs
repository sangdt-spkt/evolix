use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RefLabelKind {
    /// `HEAD` itself when detached.
    Head,
    Local,
    Remote,
    Tag,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RefLabel {
    pub name: String,
    pub kind: RefLabelKind,
    /// The branch HEAD points to.
    pub current: bool,
}

/// Graph drawing for one row. Columns are lane indices.
/// The row is split at the node: `top` segments run from the row's top edge to
/// the middle, `bottom` from the middle to the bottom edge.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphRow {
    /// Column of this commit's dot.
    pub col: u16,
    /// `(from, to)`: top edge column → middle column.
    pub top: Vec<(u16, u16)>,
    /// `(from, to)`: middle column → bottom edge column.
    pub bottom: Vec<(u16, u16)>,
    /// Merge commit (more than one parent).
    pub merge: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub oid: String,
    pub short: String,
    pub parents: Vec<String>,
    pub author: String,
    pub email: String,
    /// Author time, unix seconds.
    pub date: i64,
    pub subject: String,
    pub refs: Vec<RefLabel>,
    pub graph: GraphRow,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogPage {
    pub commits: Vec<Commit>,
    /// More commits exist after this page.
    pub more: bool,
    pub ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitFile {
    pub path: String,
    pub old_path: Option<String>,
    /// `A` `M` `D` `R` `C` `T`
    pub code: char,
    /// `None` for binary files.
    pub added: Option<u32>,
    pub removed: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitInfo {
    pub oid: String,
    pub parents: Vec<String>,
    pub author: String,
    pub email: String,
    pub date: i64,
    pub committer: String,
    pub commit_date: i64,
    /// Full message (subject + body).
    pub message: String,
    /// Changes against the first parent (or the empty tree for a root commit).
    pub files: Vec<CommitFile>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ResetMode {
    Soft,
    Mixed,
    Hard,
}

/// Progress of a network operation, parsed from git's `--progress` output.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    /// e.g. "Receiving objects".
    pub phase: String,
    pub pct: Option<u8>,
}
