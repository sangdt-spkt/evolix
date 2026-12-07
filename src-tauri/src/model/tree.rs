use serde::Serialize;

/// One entry of a worktree directory listing.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TreeEntry {
    pub name: String,
    /// Repo-relative path with `/` separators.
    pub path: String,
    pub dir: bool,
}

/// A file's content for the viewer.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileBlob {
    pub path: String,
    pub size: u64,
    /// Contains NUL bytes in the first 8 KiB: not shown as text.
    pub binary: bool,
    /// Over the big-file threshold: shown without syntax highlight.
    pub big: bool,
    /// `None` when binary or too large to load.
    pub text: Option<String>,
}

/// A quick-open match: path and the UTF-16 offsets of matched chars.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileHit {
    pub path: String,
    pub hits: Vec<u32>,
}
