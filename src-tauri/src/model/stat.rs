use serde::{Deserialize, Serialize};

use super::OpState;

/// Which list a change belongs to. A file can be in both `Staged` and `Unstaged`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Area {
    Staged,
    Unstaged,
    Untracked,
    Conflict,
}

/// One changed path.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    /// Repo-relative path, `/` separated.
    pub path: String,
    /// Source path of a rename/copy.
    pub orig: Option<String>,
    /// `M` modified · `A` added · `D` deleted · `R` renamed · `C` copied ·
    /// `T` type change · `U` conflict · `?` untracked.
    pub code: char,
    /// Conflict detail from porcelain XY, e.g. `UU` both modified, `AA` both added.
    pub xy: Option<String>,
}

/// Working tree status (`git status --porcelain=v2 --branch`).
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub branch: Option<String>,
    pub oid: Option<String>,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub staged: Vec<Change>,
    pub unstaged: Vec<Change>,
    pub untracked: Vec<Change>,
    pub conflicts: Vec<Change>,
    /// Merge / rebase / cherry-pick / revert in progress.
    pub op: Option<OpState>,
    /// Time git took, for the status bar.
    pub ms: u64,
}
