use std::sync::Arc;

use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, State};

use super::blocking;
use crate::askpass::{self, Askpass};
use crate::error::Result;
use crate::git::remote::{self, NetOp};
use crate::model::Progress;
use crate::state::AppState;

/// Fetch / pull / push. Progress streams through `on_progress`; one job per repo.
#[tauri::command]
pub async fn net_run(
    app: AppHandle,
    state: State<'_, AppState>,
    ask: State<'_, Arc<Askpass>>,
    repo_id: u32,
    op: NetOp,
    on_progress: Channel<Progress>,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    let job = state.start_job(repo_id)?;
    let res = blocking(move || {
        let args = remote::args(&git, op)?;
        remote::run(&git, &args, repo_id, &job, |p| {
            let _ = on_progress.send(p);
        })
    })
    .await;
    state.end_job(repo_id);
    // A canceled job can leave a prompt open: close it, free its helper.
    let closed = ask.cancel(repo_id);
    if !closed.is_empty() {
        let _ = app.emit(askpass::CLOSED, closed);
    }
    res
}

#[tauri::command]
pub fn net_cancel(state: State<'_, AppState>, repo_id: u32) {
    state.cancel_job(repo_id);
}
