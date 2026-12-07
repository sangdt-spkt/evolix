//! Tauri commands: thin wrappers that validate input, call a domain module
//! and map errors. No git or business logic lives here.

mod askpass;
mod branch;
mod commit;
mod diff;
mod log;
mod op;
mod remote;
mod repo;
mod status;
mod term;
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
        tree::files_find,
        status::status_load,
        status::stage,
        status::unstage,
        status::discard,
        diff::diff_file,
        diff::diff_hunk,
        diff::diff_commit_file,
        log::log_page,
        log::commit_info,
        commit::commit_create,
        commit::commit_head_message,
        commit::commit_reset,
        commit::commit_checkout,
        op::op_merge,
        op::op_rebase,
        op::op_cherry_pick,
        op::op_revert,
        op::op_act,
        op::conflict_load,
        op::conflict_save,
        op::conflict_take,
        askpass::askpass_reply,
        remote::net_run,
        remote::net_cancel,
        term::term_open,
        term::term_write,
        term::term_resize,
        term::term_close,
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
