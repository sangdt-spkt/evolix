//! Tauri commands: thin wrappers that validate input, call a domain module
//! and map errors. No git or business logic lives here.

mod branch;
mod diff;
mod repo;
mod status;
mod tree;

use crate::error::{AppError, Result};

/// Every command exposed to the frontend. Register new ones here.
pub fn handlers() -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        repo::repo_open,
        repo::repo_close,
        repo::repo_head,
        repo::recent_list,
        repo::recent_forget,
        branch::branch_list,
        branch::branch_checkout,
        branch::branch_create,
        branch::branch_rename,
        branch::branch_delete,
        tree::tree_list,
        tree::file_read,
        status::status_load,
        status::stage,
        status::unstage,
        status::discard,
        diff::diff_file,
        diff::diff_hunk,
    ]
}

/// Run blocking work (git processes, file IO) off the async runtime.
pub async fn blocking<T, F>(job: F) -> Result<T>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|e| AppError::Other(format!("task failed: {e}")))?
}
