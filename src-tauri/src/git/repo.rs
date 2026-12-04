use std::path::{Path, PathBuf};

use super::cli::{exec, Git};
use crate::error::{AppError, Result};
use crate::model::Head;

/// Find the worktree root that contains `path`.
pub fn discover(path: &Path) -> Result<PathBuf> {
    if !path.is_dir() {
        return Err(AppError::NotRepo(path.display().to_string()));
    }
    let out = exec(path, &["rev-parse", "--show-toplevel"])?;
    if !out.status.success() {
        return Err(AppError::NotRepo(path.display().to_string()));
    }
    let root = String::from_utf8_lossy(&out.stdout).trim_end().to_owned();
    Ok(PathBuf::from(root))
}

/// Current branch and commit. Handles detached HEAD and unborn branches.
pub fn head(git: &Git) -> Result<Head> {
    let branch = git.text_opt(&["symbolic-ref", "--short", "-q", "HEAD"])?;
    let oid = git.text_opt(&["rev-parse", "--verify", "-q", "--short", "HEAD"])?;
    Ok(Head {
        detached: branch.is_none(),
        branch,
        oid,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn init() -> (tempfile::TempDir, Git) {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::new(dir.path());
        git.run(&["init", "-q", "-b", "main"]).unwrap();
        git.run(&["config", "user.email", "t@t"]).unwrap();
        git.run(&["config", "user.name", "t"]).unwrap();
        (dir, git)
    }

    #[test]
    fn discover_finds_root_from_subdir() {
        let (dir, _git) = init();
        let sub = dir.path().join("a/b");
        std::fs::create_dir_all(&sub).unwrap();
        let root = discover(&sub).unwrap();
        assert_eq!(
            root.canonicalize().unwrap(),
            dir.path().canonicalize().unwrap()
        );
    }

    #[test]
    fn discover_rejects_plain_dir() {
        let dir = tempfile::tempdir().unwrap();
        assert!(matches!(discover(dir.path()), Err(AppError::NotRepo(_))));
    }

    #[test]
    fn head_unborn_then_committed_then_detached() {
        let (_dir, git) = init();
        let h = head(&git).unwrap();
        assert_eq!(h.branch.as_deref(), Some("main"));
        assert!(h.oid.is_none());

        git.run(&["commit", "-q", "--allow-empty", "-m", "c1"])
            .unwrap();
        let h = head(&git).unwrap();
        assert!(h.oid.is_some() && !h.detached);

        git.run(&["checkout", "-q", "--detach"]).unwrap();
        let h = head(&git).unwrap();
        assert!(h.detached && h.branch.is_none());
    }
}
