use serde::{Deserialize, Serialize};

/// A multi-step operation git can stop in the middle of.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OpKind {
    Merge,
    Rebase,
    CherryPick,
    Revert,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OpAction {
    Continue,
    Skip,
    Abort,
}

/// The operation in progress, with labels for the two sides.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpState {
    pub kind: OpKind,
    /// What "ours" is: the current branch, or the rebase target.
    pub ours: String,
    /// What "theirs" is: the merged branch, or the commit being applied.
    pub theirs: String,
    /// Rebase progress: step `step` of `total`.
    pub step: Option<u32>,
    pub total: Option<u32>,
    /// Prepared commit message (`MERGE_MSG`, comments stripped).
    pub msg: Option<String>,
}

/// How a merge/rebase/pick/revert/continue ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Done,
    /// Stopped on conflicts; the operation is still in progress.
    Conflict,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Side {
    Ours,
    Theirs,
}

/// What changed in a region of a 3-way merge.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ChunkKind {
    /// Only ours changed: taken.
    Ours,
    /// Only theirs changed: taken.
    Theirs,
    /// Both made the same change: taken.
    Both,
    /// Both changed differently: the user decides.
    Conflict,
}

/// A changed region. Ranges are `[start, end)` line indices (0-based) in each
/// text; `result` is where it sits in the initial result.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Chunk {
    pub kind: ChunkKind,
    pub base: [u32; 2],
    pub ours: [u32; 2],
    pub theirs: [u32; 2],
    pub result: [u32; 2],
}

/// Input for the 3-pane resolver. A side is `None` when the file does not
/// exist there (added on one side, deleted on the other).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Merge3 {
    pub path: String,
    pub base: Option<String>,
    pub ours: Option<String>,
    pub theirs: Option<String>,
    /// Non-conflicting changes applied; conflicts start as the base text.
    pub result: String,
    pub chunks: Vec<Chunk>,
    pub binary: bool,
    /// Over the size limit for editing.
    pub big: bool,
    /// Every line ends with CRLF (the editor must keep it).
    pub crlf: bool,
}
