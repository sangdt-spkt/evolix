use tauri::State;

use super::blocking;
use crate::error::Result;
use crate::git::commit::{self, CommitOpts};
use crate::model::ResetMode;
use crate::state::AppState;

#[tauri::command]
pub async fn commit_create(
    state: State<'_, AppState>,
    repo_id: u32,
    msg: String,
    amend: bool,
    signoff: bool,
) -> Result<String> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || commit::commit(&git, &msg, CommitOpts { amend, signoff })).await
}

#[tauri::command]
pub async fn commit_head_message(
    state: State<'_, AppState>,
    repo_id: u32,
) -> Result<Option<String>> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || commit::head_message(&git)).await
}

#[tauri::command]
pub async fn commit_cherry_pick(
    state: State<'_, AppState>,
    repo_id: u32,
    oid: String,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || commit::cherry_pick(&git, &oid)).await
}

#[tauri::command]
pub async fn commit_revert(state: State<'_, AppState>, repo_id: u32, oid: String) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || commit::revert(&git, &oid)).await
}

#[tauri::command]
pub async fn commit_reset(
    state: State<'_, AppState>,
    repo_id: u32,
    oid: String,
    mode: ResetMode,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || commit::reset(&git, &oid, mode)).await
}

#[tauri::command]
pub async fn commit_checkout(state: State<'_, AppState>, repo_id: u32, oid: String) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || commit::checkout(&git, &oid)).await
}
