use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::State;

use super::blocking;
use crate::error::Result;
use crate::state::AppState;
use crate::term;

/// Start a shell (`shell` from settings, else the default) in a PTY at the
/// repo root (home when `repo_id` is none).
/// Output streams raw through `on_data`; `on_exit` gets the exit code once.
#[tauri::command]
pub async fn term_open(
    state: State<'_, AppState>,
    repo_id: Option<u32>,
    shell: Option<String>,
    cols: u16,
    rows: u16,
    on_data: Channel<InvokeResponseBody>,
    on_exit: Channel<Option<u32>>,
) -> Result<u32> {
    let cwd = match repo_id {
        Some(id) => state.get(id)?.root.clone(),
        None => term::home(),
    };
    let terms = state.terms.clone();
    blocking(move || {
        terms.open(
            term::shell(shell.as_deref()),
            &cwd,
            cols,
            rows,
            move |bytes| {
                let _ = on_data.send(InvokeResponseBody::Raw(bytes));
            },
            move |code| {
                let _ = on_exit.send(code);
            },
        )
    })
    .await
}

#[tauri::command]
pub async fn term_write(state: State<'_, AppState>, id: u32, data: String) -> Result<()> {
    let terms = state.terms.clone();
    blocking(move || terms.write(id, data.as_bytes())).await
}

#[tauri::command]
pub fn term_resize(state: State<'_, AppState>, id: u32, cols: u16, rows: u16) -> Result<()> {
    state.terms.resize(id, cols, rows)
}

#[tauri::command]
pub fn term_close(state: State<'_, AppState>, id: u32) {
    state.terms.close(id);
}
