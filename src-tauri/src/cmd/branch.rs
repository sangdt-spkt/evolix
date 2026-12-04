use tauri::State;

use super::blocking;
use crate::error::Result;
use crate::git::branch;
use crate::model::{Branch, RefKind};
use crate::state::AppState;

#[tauri::command]
pub async fn branch_list(state: State<'_, AppState>, repo_id: u32) -> Result<Vec<Branch>> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || branch::list(&git)).await
}

#[tauri::command]
pub async fn branch_checkout(
    state: State<'_, AppState>,
    repo_id: u32,
    name: String,
    kind: RefKind,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || branch::checkout(&git, &name, kind)).await
}

#[tauri::command]
pub async fn branch_create(
    state: State<'_, AppState>,
    repo_id: u32,
    name: String,
    start: Option<String>,
    switch: bool,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || branch::create(&git, &name, start.as_deref(), switch)).await
}

#[tauri::command]
pub async fn branch_rename(
    state: State<'_, AppState>,
    repo_id: u32,
    old: String,
    new: String,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || branch::rename(&git, &old, &new)).await
}

#[tauri::command]
pub async fn branch_delete(
    state: State<'_, AppState>,
    repo_id: u32,
    name: String,
    force: bool,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || branch::delete(&git, &name, force)).await
}
