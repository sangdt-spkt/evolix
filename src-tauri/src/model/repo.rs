use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Head {
    /// Short branch name; `None` when detached.
    pub branch: Option<String>,
    /// Short commit id; `None` on an unborn branch.
    pub oid: Option<String>,
    pub detached: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoInfo {
    pub id: u32,
    pub root: String,
    pub name: String,
    pub head: Head,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentRepo {
    pub root: String,
    pub name: String,
    /// Unix seconds.
    pub opened_at: u64,
}
