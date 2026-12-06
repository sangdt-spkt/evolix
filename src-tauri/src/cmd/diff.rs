use tauri::State;

use super::blocking;
use crate::diff::{self, Scope, Target};
use crate::error::Result;
use crate::model::{Area, DiffOpts, FileDiff, HunkAction};
use crate::state::AppState;

#[tauri::command]
pub async fn diff_file(
    state: State<'_, AppState>,
    repo_id: u32,
    area: Area,
    path: String,
    orig: Option<String>,
    opts: DiffOpts,
) -> Result<FileDiff> {
    let root = state.get(repo_id)?.root.clone();
    blocking(move || {
        let t = Target {
            scope: Scope::Area(area),
            path: &path,
            orig: orig.as_deref(),
        };
        diff::file_diff(&root, &t, opts)
    })
    .await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn diff_hunk(
    state: State<'_, AppState>,
    repo_id: u32,
    area: Area,
    path: String,
    orig: Option<String>,
    opts: DiffOpts,
    hunk: usize,
    action: HunkAction,
) -> Result<()> {
    let repo = state.get(repo_id)?;
    let (git, root) = (repo.git.clone(), repo.root.clone());
    blocking(move || {
        let t = Target {
            scope: Scope::Area(area),
            path: &path,
            orig: orig.as_deref(),
        };
        diff::apply_hunk(&git, &root, &t, opts, hunk, action)
    })
    .await
}

/// One file of a commit, against the commit's first parent.
#[tauri::command]
pub async fn diff_commit_file(
    state: State<'_, AppState>,
    repo_id: u32,
    oid: String,
    parent: Option<String>,
    path: String,
    orig: Option<String>,
    opts: DiffOpts,
) -> Result<FileDiff> {
    let root = state.get(repo_id)?.root.clone();
    blocking(move || {
        let t = Target {
            scope: Scope::Commit {
                oid: &oid,
                parent: parent.as_deref(),
            },
            path: &path,
            orig: orig.as_deref(),
        };
        diff::file_diff(&root, &t, opts)
    })
    .await
}
