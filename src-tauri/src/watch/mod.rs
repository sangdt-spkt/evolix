//! File watcher per open repo. Debounces raw fs events and reports which
//! kinds of state changed, so the UI refreshes only what it must.
//!
//! On Linux (inotify has no recursive mode and every watched dir costs a
//! kernel watch) only non-ignored dirs are watched, one by one: a repo with a
//! huge `node_modules/` or `target/` stays far below the watch limit. macOS
//! (FSEvents) and Windows watch the root recursively, which is native there.

mod rules;

use std::collections::{BTreeSet, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::time::Duration;

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;

use crate::error::{AppError, Result};
use rules::Rules;

const DEBOUNCE: Duration = Duration::from_millis(150);
const PER_DIR: bool = cfg!(target_os = "linux");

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

enum Msg {
    Fs(notify::Result<Event>),
    Stop,
}

/// Keeps watching while alive; dropping it stops the watcher and its thread.
pub struct RepoWatch {
    tx: Sender<Msg>,
}

impl Drop for RepoWatch {
    fn drop(&mut self) {
        let _ = self.tx.send(Msg::Stop);
    }
}

/// Watch `root` (worktree) and `git_dir`; `emit` gets each debounced batch.
/// Setting up the watches (a tree walk on Linux) runs on the watcher thread.
pub fn start(
    root: PathBuf,
    git_dir: PathBuf,
    emit: impl Fn(Vec<Kind>) + Send + 'static,
) -> Result<RepoWatch> {
    let (tx, rx) = channel();
    let fs_tx = tx.clone();
    let watcher = notify::recommended_watcher(move |ev| {
        let _ = fs_tx.send(Msg::Fs(ev));
    })
    .map_err(|e| AppError::Other(format!("watch: {e}")))?;

    std::thread::Builder::new()
        .name("watch".into())
        .spawn(move || {
            let mut w = Tree {
                rules: Rules::new(&root, &git_dir),
                root,
                git_dir,
                watcher,
                dirs: HashSet::new(),
                full: false,
            };
            w.init();
            w.run(rx, emit);
        })?;
    Ok(RepoWatch { tx })
}

struct Tree {
    root: PathBuf,
    git_dir: PathBuf,
    rules: Rules,
    watcher: RecommendedWatcher,
    /// Dirs watched one by one (Linux).
    dirs: HashSet<PathBuf>,
    /// Hit the OS watch limit: stop adding (focus refresh still works).
    full: bool,
}

impl Tree {
    fn init(&mut self) {
        if PER_DIR {
            self.add_tree(&self.root.clone());
            self.watch(&self.git_dir.clone(), RecursiveMode::NonRecursive);
            self.watch(&self.git_dir.join("refs"), RecursiveMode::Recursive);
        } else {
            self.watch(&self.root.clone(), RecursiveMode::Recursive);
            if !self.git_dir.starts_with(&self.root) {
                self.watch(&self.git_dir.clone(), RecursiveMode::Recursive);
            }
        }
    }

    fn watch(&mut self, path: &Path, mode: RecursiveMode) -> bool {
        if self.full {
            return false;
        }
        match self.watcher.watch(path, mode) {
            Ok(()) => true,
            Err(e) if matches!(e.kind, notify::ErrorKind::MaxFilesWatch) => {
                tracing::warn!(
                    "watch limit reached at {}; raise fs.inotify.max_user_watches",
                    path.display()
                );
                self.full = true;
                false
            }
            // Vanished meanwhile, permission denied…: skip that dir.
            Err(e) => {
                tracing::debug!("watch {}: {e}", path.display());
                false
            }
        }
    }

    /// Watch `dir` and every non-ignored dir below it (Linux).
    fn add_tree(&mut self, dir: &Path) {
        let mut stack = vec![dir.to_owned()];
        while let Some(abs) = stack.pop() {
            if self.dirs.contains(&abs) {
                continue;
            }
            if !self.watch(&abs, RecursiveMode::NonRecursive) {
                if self.full {
                    return;
                }
                continue;
            }
            self.dirs.insert(abs.clone());
            let Ok(list) = std::fs::read_dir(&abs) else {
                continue;
            };
            for entry in list.flatten() {
                // Symlinked dirs are not followed (git doesn't either).
                if !entry.file_type().is_ok_and(|t| t.is_dir()) || entry.file_name() == ".git" {
                    continue;
                }
                let child = entry.path();
                let Ok(rel) = child.strip_prefix(&self.root) else {
                    continue;
                };
                if !self.rules.matches(rel, true) {
                    stack.push(child);
                }
            }
        }
    }

    fn run(&mut self, rx: Receiver<Msg>, emit: impl Fn(Vec<Kind>)) {
        let mut kinds = BTreeSet::new();
        loop {
            // Wait for the first event, then gather more until quiet.
            let timeout = if kinds.is_empty() {
                Duration::from_secs(3600)
            } else {
                DEBOUNCE
            };
            match rx.recv_timeout(timeout) {
                Ok(Msg::Fs(Ok(ev))) => self.on_event(ev, &mut kinds),
                Ok(Msg::Fs(Err(e))) => tracing::warn!("watch error: {e}"),
                Err(RecvTimeoutError::Timeout) => {
                    if !kinds.is_empty() {
                        emit(std::mem::take(&mut kinds).into_iter().collect());
                    }
                }
                Ok(Msg::Stop) | Err(RecvTimeoutError::Disconnected) => break,
            }
        }
    }

    fn on_event(&mut self, ev: Event, kinds: &mut BTreeSet<Kind>) {
        if matches!(ev.kind, EventKind::Access(_)) {
            return;
        }
        for path in &ev.paths {
            if path.file_name().is_some_and(|n| n == ".gitignore") {
                self.rules.reload(path);
                if PER_DIR {
                    // Rules changed: pick up dirs that are no longer ignored.
                    if let Some(dir) = path.parent() {
                        self.add_tree(dir);
                    }
                }
            }
            let Some(kind) = self.rules.classify(path) else {
                continue;
            };
            kinds.insert(kind);
            if PER_DIR && kind == Kind::Worktree {
                if matches!(ev.kind, EventKind::Remove(_)) {
                    self.dirs.remove(path);
                } else if path.is_dir() {
                    // New or moved-in dir: it may already hold subdirs.
                    self.add_tree(path);
                }
            }
        }
    }
}

/// Set up the watches synchronously; returns how many dirs are watched.
#[cfg(test)]
pub fn init_count(root: &Path, git_dir: &Path) -> usize {
    let mut w = Tree {
        rules: Rules::new(root, git_dir),
        root: root.to_owned(),
        git_dir: git_dir.to_owned(),
        watcher: notify::recommended_watcher(|_| {}).unwrap(),
        dirs: HashSet::new(),
        full: false,
    };
    w.init();
    w.dirs.len()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::mpsc;

    fn wait(rx: &mpsc::Receiver<Vec<Kind>>) -> Option<Vec<Kind>> {
        rx.recv_timeout(Duration::from_secs(3)).ok()
    }

    #[test]
    fn reports_changes_and_skips_ignored() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().to_owned();
        let git = root.join(".git");
        fs::create_dir_all(git.join("refs/heads")).unwrap();
        fs::create_dir_all(root.join("src")).unwrap();
        fs::create_dir_all(root.join("node_modules/a/b")).unwrap();
        fs::write(root.join(".gitignore"), "node_modules/\n").unwrap();

        let (tx, rx) = mpsc::channel();
        let _w = start(root.clone(), git.clone(), move |k| {
            let _ = tx.send(k);
        })
        .unwrap();
        std::thread::sleep(Duration::from_millis(200)); // let the walk finish

        fs::write(root.join("node_modules/a/b/x.js"), "x").unwrap();
        assert_eq!(rx.recv_timeout(Duration::from_millis(600)).ok(), None);

        fs::write(root.join("src/a.rs"), "a").unwrap();
        assert_eq!(wait(&rx), Some(vec![Kind::Worktree]));

        // A dir created after start is watched too.
        fs::create_dir_all(root.join("src/new/deep")).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        let _ = rx.try_recv();
        fs::write(root.join("src/new/deep/b.rs"), "b").unwrap();
        assert_eq!(wait(&rx), Some(vec![Kind::Worktree]));

        fs::write(git.join("index"), "i").unwrap();
        assert_eq!(wait(&rx), Some(vec![Kind::Index]));
        fs::write(git.join("refs/heads/main"), "r").unwrap();
        assert_eq!(wait(&rx), Some(vec![Kind::Refs]));
    }
}
