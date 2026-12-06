//! Create commits and act on existing ones (cherry-pick, revert, reset).

use super::cli::Git;
use crate::error::{AppError, Result};
use crate::model::ResetMode;

#[derive(Debug, Clone, Copy, Default)]
pub struct CommitOpts {
    pub amend: bool,
    pub signoff: bool,
}

/// Commit the index. The message goes through stdin, so any text is safe.
/// Returns the new commit's short oid.
pub fn commit(git: &Git, msg: &str, opts: CommitOpts) -> Result<String> {
    if msg.trim().is_empty() {
        return Err(AppError::Other("the commit message is empty".into()));
    }
    let mut args = vec!["commit", "--cleanup=strip", "-F", "-"];
    if opts.amend {
        args.push("--amend");
    }
    if opts.signoff {
        args.push("--signoff");
    }
    git.run_stdin(&args, msg.as_bytes())?;
    Ok(git
        .text_opt(&["rev-parse", "--short", "HEAD"])?
        .unwrap_or_default())
}

/// Message of HEAD (to prefill an amend), or `None` on an unborn branch.
pub fn head_message(git: &Git) -> Result<Option<String>> {
    if git
        .text_opt(&["rev-parse", "--verify", "-q", "HEAD"])?
        .is_none()
    {
        return Ok(None);
    }
    git.text_opt(&["log", "-1", "--format=%B", "HEAD"])
}

/// Mainline option for merge commits (pick/revert relative to the first parent).
fn mainline(git: &Git, oid: &str) -> Result<bool> {
    let parents = git
        .text_opt(&["rev-list", "--parents", "-n", "1", oid])?
        .unwrap_or_default();
    Ok(parents.split_whitespace().count() > 2)
}

pub fn cherry_pick(git: &Git, oid: &str) -> Result<()> {
    let mut args = vec!["cherry-pick"];
    if mainline(git, oid)? {
        args.extend(["-m", "1"]);
    }
    args.push(oid);
    git.run(&args).map(drop)
}

pub fn revert(git: &Git, oid: &str) -> Result<()> {
    let mut args = vec!["revert", "--no-edit"];
    if mainline(git, oid)? {
        args.extend(["-m", "1"]);
    }
    args.push(oid);
    git.run(&args).map(drop)
}

pub fn reset(git: &Git, oid: &str, mode: ResetMode) -> Result<()> {
    let flag = match mode {
        ResetMode::Soft => "--soft",
        ResetMode::Mixed => "--mixed",
        ResetMode::Hard => "--hard",
    };
    git.run(&["reset", "-q", flag, oid]).map(drop)
}

/// Detached checkout of a commit.
pub fn checkout(git: &Git, oid: &str) -> Result<()> {
    git.run(&["checkout", "-q", "--detach", oid]).map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn commit_amend_revert_reset() {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::new(dir.path());
        for a in [
            &["init", "-q", "-b", "main"][..],
            &["config", "user.email", "t@t"],
            &["config", "user.name", "t"],
        ] {
            git.run(a).unwrap();
        }
        assert_eq!(head_message(&git).unwrap(), None);
        assert!(commit(&git, "  \n", CommitOpts::default()).is_err());

        fs::write(dir.path().join("a"), "1\n").unwrap();
        git.run(&["add", "a"]).unwrap();
        commit(
            &git,
            "first\n\n# not a comment with -F? stripped",
            CommitOpts::default(),
        )
        .unwrap();
        assert_eq!(head_message(&git).unwrap().as_deref(), Some("first"));

        commit(
            &git,
            "first, amended",
            CommitOpts {
                amend: true,
                signoff: true,
            },
        )
        .unwrap();
        let msg = head_message(&git).unwrap().unwrap();
        assert!(msg.starts_with("first, amended") && msg.contains("Signed-off-by: t <t@t>"));

        fs::write(dir.path().join("a"), "2\n").unwrap();
        git.run(&["commit", "-q", "-am", "second"]).unwrap();
        let second = git.text_opt(&["rev-parse", "HEAD"]).unwrap().unwrap();
        revert(&git, &second).unwrap();
        assert_eq!(fs::read_to_string(dir.path().join("a")).unwrap(), "1\n");

        reset(&git, &second, ResetMode::Hard).unwrap();
        assert_eq!(fs::read_to_string(dir.path().join("a")).unwrap(), "2\n");
        checkout(&git, "HEAD~1").unwrap();
        assert!(git
            .text_opt(&["symbolic-ref", "-q", "HEAD"])
            .unwrap()
            .is_none());
    }
}
