use tauri::State;

use super::blocking;
use crate::error::Result;
use crate::git::{stage as ops, status};
use crate::model::{Area, Status};
use crate::state::AppState;

#[tauri::command]
pub async fn status_load(state: State<'_, AppState>, repo_id: u32) -> Result<Status> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || status::load(&git)).await
}

#[tauri::command]
pub async fn stage(state: State<'_, AppState>, repo_id: u32, paths: Vec<String>) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || ops::stage(&git, &paths)).await
}

#[tauri::command]
pub async fn unstage(state: State<'_, AppState>, repo_id: u32, paths: Vec<String>) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || ops::unstage(&git, &paths)).await
}

/// Discard changes: worktree edits of tracked files, or delete untracked files.
#[tauri::command]
pub async fn discard(
    state: State<'_, AppState>,
    repo_id: u32,
    area: Area,
    paths: Vec<String>,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || match area {
        Area::Untracked => ops::remove_untracked(&git, &paths),
        _ => ops::discard(&git, &paths),
    })
    .await
}
