use tauri::State;

use super::blocking;
use crate::error::Result;
use crate::git::tree;
use crate::model::{FileBlob, TreeEntry};
use crate::state::AppState;

#[tauri::command]
pub async fn tree_list(
    state: State<'_, AppState>,
    repo_id: u32,
    dir: String,
) -> Result<Vec<TreeEntry>> {
    let root = state.get(repo_id)?.root.clone();
    blocking(move || tree::list_dir(&root, &dir)).await
}

#[tauri::command]
pub async fn file_read(state: State<'_, AppState>, repo_id: u32, path: String) -> Result<FileBlob> {
    let root = state.get(repo_id)?.root.clone();
    blocking(move || tree::read_file(&root, &path)).await
}
