use tauri::State;

use super::blocking;
use crate::error::Result;
use crate::git::log;
use crate::model::{CommitInfo, LogPage};
use crate::state::AppState;

#[tauri::command]
pub async fn log_page(
    state: State<'_, AppState>,
    repo_id: u32,
    skip: usize,
    limit: usize,
    all: bool,
) -> Result<LogPage> {
    let git = state.get(repo_id)?.git.clone();
    let mut cur = state.take_log(repo_id);
    let (page, cur) = blocking(move || {
        let page = log::page(&git, &mut cur, skip, limit.min(5000), all);
        Ok((page, cur))
    })
    .await?;
    state.set_log(repo_id, cur);
    page
}

#[tauri::command]
pub async fn commit_info(
    state: State<'_, AppState>,
    repo_id: u32,
    oid: String,
) -> Result<CommitInfo> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || log::info(&git, &oid)).await
}
