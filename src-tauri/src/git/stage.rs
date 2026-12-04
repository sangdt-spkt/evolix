//! Stage / unstage / discard. Paths go through stdin (`--pathspec-from-file`)
//! so any number of files works without hitting command-line limits.

use super::cli::Git;
use crate::error::Result;

/// NUL-separated pathspecs, taken literally (no globbing).
fn specs(paths: &[String]) -> Vec<u8> {
    let mut buf = Vec::new();
    for p in paths {
        buf.extend_from_slice(p.as_bytes());
        buf.push(0);
    }
    buf
}

fn run_paths(git: &Git, args: &[&str], paths: &[String]) -> Result<()> {
    if paths.is_empty() {
        return Ok(());
    }
    let mut all = vec!["--literal-pathspecs"];
    all.extend_from_slice(args);
    all.extend(["--pathspec-from-file=-", "--pathspec-file-nul"]);
    git.run_stdin(&all, &specs(paths)).map(drop)
}

/// `git add -A`: stages modifications, additions and deletions.
pub fn stage(git: &Git, paths: &[String]) -> Result<()> {
    run_paths(git, &["add", "-A"], paths)
}

pub fn unstage(git: &Git, paths: &[String]) -> Result<()> {
    let born = git
        .text_opt(&["rev-parse", "--verify", "-q", "HEAD"])?
        .is_some();
    if born {
        run_paths(git, &["restore", "--staged"], paths)
    } else {
        // No HEAD to restore from yet: just drop the entries from the index.
        run_paths(
            git,
            &["rm", "--cached", "-r", "-q", "--ignore-unmatch"],
            paths,
        )
    }
}

/// Throw away worktree changes of tracked files (back to the index version).
pub fn discard(git: &Git, paths: &[String]) -> Result<()> {
    run_paths(git, &["restore", "--worktree"], paths)
}

/// Delete untracked files. `git clean` has no pathspec-from-file, so chunk.
pub fn remove_untracked(git: &Git, paths: &[String]) -> Result<()> {
    for chunk in paths.chunks(200) {
        let mut args = vec!["--literal-pathspecs", "clean", "-f", "-q", "--"];
        args.extend(chunk.iter().map(String::as_str));
        git.run(&args)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::status;
    use std::fs;

    fn repo() -> (tempfile::TempDir, Git) {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::new(dir.path());
        for a in [
            &["init", "-q", "-b", "main"][..],
            &["config", "user.email", "t@t"],
            &["config", "user.name", "t"],
        ] {
            git.run(a).unwrap();
        }
        (dir, git)
    }

    fn v(xs: &[&str]) -> Vec<String> {
        xs.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn stage_unstage_on_unborn_and_born_repo() {
        let (dir, git) = repo();
        fs::write(dir.path().join("a b.txt"), "1").unwrap();
        fs::write(dir.path().join("*.txt"), "glob-looking name").unwrap();

        stage(&git, &v(&["a b.txt", "*.txt"])).unwrap();
        assert_eq!(status::load(&git).unwrap().staged.len(), 2);
        unstage(&git, &v(&["*.txt"])).unwrap(); // literal: must not unstage "a b.txt"
        let st = status::load(&git).unwrap();
        assert_eq!((st.staged.len(), st.untracked.len()), (1, 1));

        git.run(&["commit", "-q", "-m", "c1"]).unwrap();
        fs::write(dir.path().join("a b.txt"), "2").unwrap();
        stage(&git, &v(&["a b.txt"])).unwrap();
        unstage(&git, &v(&["a b.txt"])).unwrap();
        assert_eq!(status::load(&git).unwrap().unstaged.len(), 1);
    }

    #[test]
    fn discard_and_remove_untracked() {
        let (dir, git) = repo();
        fs::write(dir.path().join("t.txt"), "orig").unwrap();
        stage(&git, &v(&["t.txt"])).unwrap();
        git.run(&["commit", "-q", "-m", "c1"]).unwrap();

        fs::write(dir.path().join("t.txt"), "changed").unwrap();
        fs::write(dir.path().join("new.txt"), "x").unwrap();
        discard(&git, &v(&["t.txt"])).unwrap();
        remove_untracked(&git, &v(&["new.txt"])).unwrap();

        assert_eq!(
            fs::read_to_string(dir.path().join("t.txt")).unwrap(),
            "orig"
        );
        assert!(!dir.path().join("new.txt").exists());
        let st = status::load(&git).unwrap();
        assert!(st.unstaged.is_empty() && st.untracked.is_empty());
    }
}
