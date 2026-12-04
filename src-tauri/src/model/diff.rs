use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LineKind {
    Ctx,
    Add,
    Del,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: LineKind,
    /// 1-based line numbers; `None` on the side the line doesn't exist.
    pub old: Option<u32>,
    pub new: Option<u32>,
    /// Without the line terminator.
    pub text: String,
    /// Changed word ranges `[from, to)` in UTF-16 units (JS string indices).
    pub words: Vec<(u32, u32)>,
    /// Last line of its file and lacks a trailing newline.
    pub no_eol: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hunk {
    /// 1-based start lines and lengths, as in a `@@ -a,b +c,d @@` header.
    pub old_start: u32,
    pub old_len: u32,
    pub new_start: u32,
    pub new_len: u32,
    pub lines: Vec<DiffLine>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    pub path: String,
    pub old_path: Option<String>,
    pub binary: bool,
    /// Too large to diff at all.
    pub too_large: bool,
    /// Big enough that the UI should skip syntax highlighting.
    pub big: bool,
    pub added: u32,
    pub removed: u32,
    pub old_total: u32,
    pub new_total: u32,
    pub hunks: Vec<Hunk>,
    pub ms: u64,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffOpts {
    /// Context lines around each change; `u32::MAX` = whole file.
    pub ctx: u32,
    pub ignore_ws: bool,
}

impl Default for DiffOpts {
    fn default() -> Self {
        Self {
            ctx: 3,
            ignore_ws: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum HunkAction {
    Stage,
    Unstage,
    Discard,
}
