use tauri::State;

use super::blocking;
use crate::diff::merge3;
use crate::error::Result;
use crate::git::op;
use crate::model::{Merge3, OpAction, OpKind, Outcome, Side};
use crate::state::AppState;

#[tauri::command]
pub async fn op_merge(state: State<'_, AppState>, repo_id: u32, rev: String) -> Result<Outcome> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || op::merge(&git, &rev)).await
}

#[tauri::command]
pub async fn op_rebase(state: State<'_, AppState>, repo_id: u32, rev: String) -> Result<Outcome> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || op::rebase(&git, &rev)).await
}

#[tauri::command]
pub async fn op_cherry_pick(
    state: State<'_, AppState>,
    repo_id: u32,
    oid: String,
) -> Result<Outcome> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || op::cherry_pick(&git, &oid)).await
}

#[tauri::command]
pub async fn op_revert(state: State<'_, AppState>, repo_id: u32, oid: String) -> Result<Outcome> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || op::revert(&git, &oid)).await
}

/// Continue / skip / abort the operation in progress.
#[tauri::command]
pub async fn op_act(
    state: State<'_, AppState>,
    repo_id: u32,
    kind: OpKind,
    action: OpAction,
    msg: Option<String>,
) -> Result<Outcome> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || op::act(&git, kind, action, msg.as_deref())).await
}

#[tauri::command]
pub async fn conflict_load(
    state: State<'_, AppState>,
    repo_id: u32,
    path: String,
) -> Result<Merge3> {
    let root = state.get(repo_id)?.root.clone();
    blocking(move || merge3::load(&root, &path)).await
}

/// Write the resolved file and `git add` it.
#[tauri::command]
pub async fn conflict_save(
    state: State<'_, AppState>,
    repo_id: u32,
    path: String,
    text: String,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || op::save(&git, &path, &text)).await
}

/// Resolve whole files with ours or theirs.
#[tauri::command]
pub async fn conflict_take(
    state: State<'_, AppState>,
    repo_id: u32,
    paths: Vec<String>,
    side: Side,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || op::take(&git, &paths, side)).await
}
