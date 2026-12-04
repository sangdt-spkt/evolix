use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use crate::error::{AppError, Result};
use crate::git::Git;
use crate::watch::RepoWatch;

/// An open repository.
#[derive(Debug)]
pub struct Repo {
    pub id: u32,
    pub root: PathBuf,
    pub git: Git,
}

impl Repo {
    pub fn name(&self) -> String {
        self.root
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| self.root.display().to_string())
    }
}

/// App-wide state shared by all commands.
#[derive(Default)]
pub struct AppState {
    inner: Mutex<Repos>,
}

#[derive(Default)]
struct Repos {
    next: u32,
    by_id: HashMap<u32, Arc<Repo>>,
    watches: HashMap<u32, RepoWatch>,
}

impl AppState {
    /// Open a repo, reusing the existing entry if the root is already open.
    pub fn open(&self, root: PathBuf) -> Arc<Repo> {
        let mut repos = self.inner.lock().expect("state lock");
        if let Some(repo) = repos.by_id.values().find(|r| r.root == root) {
            return repo.clone();
        }
        repos.next += 1;
        let repo = Arc::new(Repo {
            id: repos.next,
            git: Git::new(&root),
            root,
        });
        repos.by_id.insert(repo.id, repo.clone());
        repo
    }

    pub fn get(&self, id: u32) -> Result<Arc<Repo>> {
        let repos = self.inner.lock().expect("state lock");
        repos.by_id.get(&id).cloned().ok_or(AppError::NoRepo(id))
    }

    pub fn close(&self, id: u32) {
        let mut repos = self.inner.lock().expect("state lock");
        repos.by_id.remove(&id);
        repos.watches.remove(&id); // drop = stop watching
    }

    pub fn is_watched(&self, id: u32) -> bool {
        self.inner
            .lock()
            .expect("state lock")
            .watches
            .contains_key(&id)
    }

    pub fn set_watch(&self, id: u32, w: RepoWatch) {
        self.inner.lock().expect("state lock").watches.insert(id, w);
    }
}
