use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use super::blocking;
use crate::error::{AppError, Result};
use crate::git::repo::{discover, head};
use crate::model::{Head, RecentRepo, RepoInfo};
use crate::recent;
use crate::state::AppState;
use crate::watch::{self, Kind};

/// Emitted when a watched repo changes on disk.
const CHANGED: &str = "repo://changed";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Changed {
    repo_id: u32,
    kinds: Vec<Kind>,
}

fn config_dir(app: &AppHandle) -> Result<PathBuf> {
    app.path()
        .app_config_dir()
        .map_err(|e| AppError::Other(format!("no config dir: {e}")))
}

#[tauri::command]
pub async fn repo_open(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<RepoInfo> {
    let root = blocking(move || discover(&PathBuf::from(path))).await?;
    let repo = state.open(root);
    if !state.is_watched(repo.id) {
        // Without a watcher the UI still works; it just won't auto-refresh.
        let git = repo.git.clone();
        let git_dir = blocking(move || git.dir().map(Path::to_owned)).await?;
        let (app2, repo_id) = (app.clone(), repo.id);
        let emit = move |kinds| {
            let _ = app2.emit(CHANGED, Changed { repo_id, kinds });
        };
        match watch::start(repo.root.clone(), git_dir, emit) {
            Ok(w) => state.set_watch(repo.id, w),
            Err(e) => tracing::warn!("{e}"),
        }
    }

    let git = repo.git.clone();
    let head = blocking(move || head(&git)).await?;

    let root = repo.root.display().to_string();
    let name = repo.name();
    let dir = config_dir(&app)?;
    let (r, n) = (root.clone(), name.clone());
    if let Err(e) = blocking(move || recent::touch(&dir, &r, &n)).await {
        // Not fatal: the repo is open even if the recent list can't be saved.
        tracing::warn!("save recent repos: {e}");
    }

    Ok(RepoInfo {
        id: repo.id,
        root,
        name,
        head,
    })
}

#[tauri::command]
pub fn repo_close(state: State<'_, AppState>, repo_id: u32) {
    state.close(repo_id);
}

#[tauri::command]
pub async fn repo_head(state: State<'_, AppState>, repo_id: u32) -> Result<Head> {
    let git = state.get(repo_id)?.git.clone();
    blocking(move || head(&git)).await
}

#[tauri::command]
pub async fn recent_list(app: AppHandle) -> Result<Vec<RecentRepo>> {
    let dir = config_dir(&app)?;
    blocking(move || Ok(recent::load(&dir))).await
}

#[tauri::command]
pub async fn recent_forget(app: AppHandle, root: String) -> Result<Vec<RecentRepo>> {
    let dir = config_dir(&app)?;
    blocking(move || recent::forget(&dir, &root)).await
}
