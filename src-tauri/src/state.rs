use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use crate::error::{AppError, Result};
use crate::git::log::Cursor;
use crate::git::remote::Job;
use crate::git::Git;
use crate::term::Terms;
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
    /// Running network job per repo (one at a time).
    jobs: Mutex<HashMap<u32, Arc<Job>>>,
    /// Integrated terminal PTYs.
    pub terms: Arc<Terms>,
    /// Quick-open file lists per repo, refreshed when the palette opens.
    files: Mutex<HashMap<u32, Arc<Vec<String>>>>,
    /// Open History reader per repo (keeps `git log` running between pages).
    logs: Mutex<HashMap<u32, Cursor>>,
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
        self.files.lock().expect("files lock").remove(&id);
        self.logs.lock().expect("logs lock").remove(&id);
    }

    /// Take the repo's log cursor (put it back with `set_log`).
    pub fn take_log(&self, id: u32) -> Option<Cursor> {
        self.logs.lock().expect("logs lock").remove(&id)
    }

    pub fn set_log(&self, id: u32, cur: Option<Cursor>) {
        if let Some(c) = cur {
            self.logs.lock().expect("logs lock").insert(id, c);
        }
    }

    pub fn files(&self, id: u32) -> Option<Arc<Vec<String>>> {
        self.files.lock().expect("files lock").get(&id).cloned()
    }

    pub fn set_files(&self, id: u32, list: Arc<Vec<String>>) {
        self.files.lock().expect("files lock").insert(id, list);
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

    /// Register a network job; fails if one is already running for the repo.
    pub fn start_job(&self, id: u32) -> Result<Arc<Job>> {
        let mut jobs = self.jobs.lock().expect("jobs lock");
        if jobs.contains_key(&id) {
            return Err(AppError::Other("another fetch/pull/push is running".into()));
        }
        let job = Arc::new(Job::default());
        jobs.insert(id, job.clone());
        Ok(job)
    }

    pub fn end_job(&self, id: u32) {
        self.jobs.lock().expect("jobs lock").remove(&id);
    }

    pub fn cancel_job(&self, id: u32) {
        if let Some(job) = self.jobs.lock().expect("jobs lock").get(&id) {
            job.cancel();
        }
    }
}
