//! File watcher per open repo. Debounces raw fs events and emits
//! `repo://changed { repoId, kinds }` so the UI refreshes only what changed.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::time::Duration;

use ignore::gitignore::{Gitignore, GitignoreBuilder};
use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::error::{AppError, Result};

pub const EVENT: &str = "repo://changed";
const DEBOUNCE: Duration = Duration::from_millis(150);

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    /// A tracked or untracked (non-ignored) file changed.
    Worktree,
    /// `.git/index` was rewritten (stage, unstage, commit…).
    Index,
    /// `.git/HEAD` moved (checkout, detach).
    Head,
    /// Branches or tags changed.
    Refs,
    /// Merge / rebase / cherry-pick state files changed.
    Op,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Payload {
    repo_id: u32,
    kinds: Vec<Kind>,
}

/// Keeps watching while alive; dropping it stops the watcher and its thread.
pub struct RepoWatch {
    _watcher: RecommendedWatcher,
}

pub fn start(app: AppHandle, repo_id: u32, root: PathBuf) -> Result<RepoWatch> {
    let (tx, rx) = channel::<notify::Result<Event>>();
    let mut watcher =
        notify::recommended_watcher(tx).map_err(|e| AppError::Other(format!("watch: {e}")))?;
    watcher
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| AppError::Other(format!("watch {}: {e}", root.display())))?;

    std::thread::Builder::new()
        .name(format!("watch-{repo_id}"))
        .spawn(move || {
            let mut ignore = load_ignore(&root);
            let mut kinds = BTreeSet::new();
            loop {
                // Wait for the first event, then gather more until quiet.
                let timeout = if kinds.is_empty() {
                    Duration::from_secs(3600)
                } else {
                    DEBOUNCE
                };
                match rx.recv_timeout(timeout) {
                    Ok(Ok(ev)) => {
                        if matches!(ev.kind, EventKind::Access(_)) {
                            continue;
                        }
                        for path in &ev.paths {
                            if path.ends_with(".gitignore") {
                                ignore = load_ignore(&root);
                            }
                            if let Some(k) = classify(&root, &ignore, path) {
                                kinds.insert(k);
                            }
                        }
                    }
                    Ok(Err(e)) => tracing::warn!("watch error: {e}"),
                    Err(RecvTimeoutError::Timeout) => {
                        if !kinds.is_empty() {
                            let kinds = std::mem::take(&mut kinds).into_iter().collect();
                            let _ = app.emit(EVENT, Payload { repo_id, kinds });
                        }
                    }
                    // Watcher dropped: repo closed.
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            }
        })?;

    Ok(RepoWatch { _watcher: watcher })
}

/// Root `.gitignore` + `.git/info/exclude`. Nested ignore files are not
/// consulted here; a stray refresh is cheap, a missed one is not.
fn load_ignore(root: &Path) -> Gitignore {
    let mut b = GitignoreBuilder::new(root);
    b.add(root.join(".gitignore"));
    b.add(root.join(".git/info/exclude"));
    b.build().unwrap_or_else(|_| Gitignore::empty())
}

fn classify(root: &Path, ignore: &Gitignore, path: &Path) -> Option<Kind> {
    let rel = path.strip_prefix(root).ok()?;
    let mut parts = rel.components().map(|c| c.as_os_str().to_string_lossy());
    let first = parts.next()?;
    if first != ".git" {
        let is_dir = path.is_dir();
        let hit = ignore.matched_path_or_any_parents(rel, is_dir);
        return (!hit.is_ignore()).then_some(Kind::Worktree);
    }
    let name = parts.next()?;
    match name.as_ref() {
        "index" => Some(Kind::Index),
        "HEAD" => Some(Kind::Head),
        "refs" | "packed-refs" => Some(Kind::Refs),
        "MERGE_HEAD" | "CHERRY_PICK_HEAD" | "REVERT_HEAD" | "REBASE_HEAD" | "rebase-merge"
        | "rebase-apply" => Some(Kind::Op),
        // objects/, logs/, *.lock, FETCH_HEAD, ORIG_HEAD…: noise.
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn classifies_paths() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::create_dir_all(root.join(".git/info")).unwrap();
        fs::write(root.join(".gitignore"), "target/\n*.log\n").unwrap();
        let ig = load_ignore(root);
        let k = |p: &str| classify(root, &ig, &root.join(p));

        assert_eq!(k("src/main.rs"), Some(Kind::Worktree));
        assert_eq!(k("target/debug/x"), None);
        assert_eq!(k("a.log"), None);
        assert_eq!(k(".git/index"), Some(Kind::Index));
        assert_eq!(k(".git/index.lock"), None);
        assert_eq!(k(".git/HEAD"), Some(Kind::Head));
        assert_eq!(k(".git/refs/heads/main"), Some(Kind::Refs));
        assert_eq!(k(".git/MERGE_HEAD"), Some(Kind::Op));
        assert_eq!(k(".git/objects/ab/cdef"), None);
    }
}
