use tauri::ipc::Channel;
use tauri::State;

use super::blocking;
use crate::error::Result;
use crate::git::remote::{self, NetOp};
use crate::model::Progress;
use crate::state::AppState;

/// Fetch / pull / push. Progress streams through `on_progress`; one job per repo.
#[tauri::command]
pub async fn net_run(
    state: State<'_, AppState>,
    repo_id: u32,
    op: NetOp,
    on_progress: Channel<Progress>,
) -> Result<()> {
    let git = state.get(repo_id)?.git.clone();
    let job = state.start_job(repo_id)?;
    let res = blocking(move || {
        let args = remote::args(&git, op)?;
        remote::run(&git, &args, &job, |p| {
            let _ = on_progress.send(p);
        })
    })
    .await;
    state.end_job(repo_id);
    res
}

#[tauri::command]
pub fn net_cancel(state: State<'_, AppState>, repo_id: u32) {
    state.cancel_job(repo_id);
}
