use tauri::State;

use super::blocking;
use crate::error::Result;
use std::sync::Arc;

use crate::find;
use crate::git::tree;
use crate::model::{FileBlob, FileHit, TreeEntry};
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

/// Quick open. `fresh` re-lists the repo's files (the palette passes it on open);
/// later keystrokes match against the cached list.
#[tauri::command]
pub async fn files_find(
    state: State<'_, AppState>,
    repo_id: u32,
    query: String,
    limit: u32,
    fresh: bool,
) -> Result<Vec<FileHit>> {
    let git = state.get(repo_id)?.git.clone();
    let cached = if fresh { None } else { state.files(repo_id) };
    let list = match cached {
        Some(l) => l,
        None => {
            let l = Arc::new(blocking(move || find::list(&git)).await?);
            state.set_files(repo_id, l.clone());
            l
        }
    };
    blocking(move || Ok(find::find(&list, &query, limit as usize))).await
}
