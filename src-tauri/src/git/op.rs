//! Merge, rebase, cherry-pick and revert: detect the one in progress, start
//! one, continue / skip / abort it, and resolve whole files.

use std::fs;
use std::path::Path;

use super::cli::{git_err, Git};
use crate::error::{AppError, Result};
use crate::model::{OpAction, OpKind, OpState, Outcome, Side};

/// The operation in progress, read from marker files in the git dir.
pub fn state(git: &Git) -> Result<Option<OpState>> {
    let dir = git.dir()?;
    let kind = if dir.join("rebase-merge").is_dir() || dir.join("rebase-apply").is_dir() {
        OpKind::Rebase
    } else if dir.join("MERGE_HEAD").is_file() {
        OpKind::Merge
    } else if dir.join("CHERRY_PICK_HEAD").is_file() {
        OpKind::CherryPick
    } else if dir.join("REVERT_HEAD").is_file() {
        OpKind::Revert
    } else {
        return Ok(None);
    };

    let st = match kind {
        OpKind::Rebase => rebase_state(git, dir)?,
        OpKind::Merge => OpState {
            kind,
            ours: branch(dir),
            theirs: merge_label(dir),
            step: None,
            total: None,
            msg: message(dir),
        },
        OpKind::CherryPick | OpKind::Revert => {
            let head = if kind == OpKind::CherryPick {
                "CHERRY_PICK_HEAD"
            } else {
                "REVERT_HEAD"
            };
            OpState {
                kind,
                ours: branch(dir),
                theirs: describe(git, &read(dir, head).unwrap_or_default())?,
                step: None,
                total: None,
                msg: message(dir),
            }
        }
    };
    Ok(Some(st))
}

fn rebase_state(git: &Git, dir: &Path) -> Result<OpState> {
    // rebase-merge: msgnum/end · rebase-apply: next/last.
    let (sub, step, total) = if dir.join("rebase-merge").is_dir() {
        ("rebase-merge", "msgnum", "end")
    } else {
        ("rebase-apply", "next", "last")
    };
    let sub = dir.join(sub);
    let num = |f: &str| read(&sub, f).and_then(|s| s.parse().ok());
    let onto = read(&sub, "onto").unwrap_or_default();
    let ours = git
        .text_opt(&[
            "for-each-ref",
            "--count=1",
            "--format=%(refname:short)",
            "--points-at",
            &onto,
        ])?
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| short(&onto));
    // The commit being replayed.
    let cur = read(dir, "REBASE_HEAD")
        .or_else(|| read(&sub, "stopped-sha"))
        .unwrap_or_default();
    let theirs = if cur.is_empty() {
        read(&sub, "head-name")
            .map(|h| h.trim_start_matches("refs/heads/").to_owned())
            .unwrap_or_default()
    } else {
        describe(git, &cur)?
    };
    Ok(OpState {
        kind: OpKind::Rebase,
        ours,
        theirs,
        step: num(step),
        total: num(total),
        msg: None,
    })
}

fn read(dir: &Path, name: &str) -> Option<String> {
    fs::read_to_string(dir.join(name))
        .ok()
        .map(|s| s.trim().to_owned())
}

fn short(oid: &str) -> String {
    oid.chars().take(7).collect()
}

/// Current branch from `HEAD` without spawning git.
fn branch(dir: &Path) -> String {
    match read(dir, "HEAD") {
        Some(h) => match h.strip_prefix("ref: refs/heads/") {
            Some(b) => b.to_owned(),
            None => short(&h),
        },
        None => "HEAD".into(),
    }
}

/// `Merge branch 'feature'` → `feature`; falls back to the short oid.
fn merge_label(dir: &Path) -> String {
    let quoted = read(dir, "MERGE_MSG").and_then(|m| {
        let first = m.lines().next()?.to_owned();
        let a = first.find('\'')?;
        let b = first[a + 1..].find('\'')?;
        Some(first[a + 1..a + 1 + b].to_owned())
    });
    quoted.unwrap_or_else(|| short(&read(dir, "MERGE_HEAD").unwrap_or_default()))
}

/// `MERGE_MSG` without git's `#` comment lines.
fn message(dir: &Path) -> Option<String> {
    let raw = read(dir, "MERGE_MSG")?;
    let msg: Vec<&str> = raw.lines().filter(|l| !l.starts_with('#')).collect();
    let msg = msg.join("\n").trim().to_owned();
    (!msg.is_empty()).then_some(msg)
}

/// `abc1234 subject` of a commit.
fn describe(git: &Git, oid: &str) -> Result<String> {
    if oid.is_empty() {
        return Ok(String::new());
    }
    Ok(git
        .text_opt(&["log", "-1", "--format=%h %s", oid])?
        .unwrap_or_else(|| short(oid)))
}

/// Run an operation that may stop on conflicts. A conflict stop is not an
/// error: the UI switches to resolving.
fn run_op(git: &Git, args: &[&str]) -> Result<Outcome> {
    let out = git.output(args)?;
    if out.status.success() {
        return Ok(Outcome::Done);
    }
    let text = |b: &[u8]| String::from_utf8_lossy(b).into_owned();
    let (stdout, stderr) = (text(&out.stdout), text(&out.stderr));
    if stdout.contains("CONFLICT") || stderr.contains("CONFLICT") {
        return Ok(Outcome::Conflict);
    }
    let msg = if stderr.trim().is_empty() {
        &stdout
    } else {
        &stderr
    };
    Err(git_err(args, msg))
}

/// Merge `rev` into the current branch.
pub fn merge(git: &Git, rev: &str) -> Result<Outcome> {
    run_op(git, &["merge", "--no-edit", rev])
}

/// Rebase the current branch onto `rev`.
pub fn rebase(git: &Git, rev: &str) -> Result<Outcome> {
    run_op(git, &["rebase", rev])
}

/// Mainline option for merge commits (pick/revert relative to the first parent).
fn mainline(git: &Git, oid: &str) -> Result<bool> {
    let parents = git
        .text_opt(&["rev-list", "--parents", "-n", "1", oid])?
        .unwrap_or_default();
    Ok(parents.split_whitespace().count() > 2)
}

pub fn cherry_pick(git: &Git, oid: &str) -> Result<Outcome> {
    let mut args = vec!["cherry-pick"];
    if mainline(git, oid)? {
        args.extend(["-m", "1"]);
    }
    args.push(oid);
    run_op(git, &args)
}

pub fn revert(git: &Git, oid: &str) -> Result<Outcome> {
    let mut args = vec!["revert", "--no-edit"];
    if mainline(git, oid)? {
        args.extend(["-m", "1"]);
    }
    args.push(oid);
    run_op(git, &args)
}

/// Continue / skip / abort. `msg` replaces the prepared commit message on
/// continue (not for rebase, which keeps each commit's own message).
pub fn act(git: &Git, kind: OpKind, action: OpAction, msg: Option<&str>) -> Result<Outcome> {
    let cmd = match kind {
        OpKind::Merge => "merge",
        OpKind::Rebase => "rebase",
        OpKind::CherryPick => "cherry-pick",
        OpKind::Revert => "revert",
    };
    let flag = match action {
        OpAction::Continue => "--continue",
        OpAction::Skip if kind == OpKind::Merge => {
            return Err(AppError::Other("a merge cannot be skipped".into()))
        }
        OpAction::Skip => "--skip",
        OpAction::Abort => "--abort",
    };
    if let (OpAction::Continue, Some(m)) = (action, msg) {
        if kind != OpKind::Rebase && !m.trim().is_empty() {
            fs::write(git.dir()?.join("MERGE_MSG"), m)?;
        }
    }
    if action == OpAction::Abort {
        return git.run(&[cmd, flag]).map(|_| Outcome::Done);
    }
    run_op(git, &[cmd, flag])
}

/// `:(literal)path`, so `*` or `:` in a name are not pathspec magic.
fn lit(path: &str) -> String {
    format!(":(literal){path}")
}

/// Resolve whole files with one side's version. A side where the file was
/// deleted resolves by deleting it.
pub fn take(git: &Git, paths: &[String], side: Side) -> Result<()> {
    let (flag, stage) = match side {
        Side::Ours => ("--ours", "2"),
        Side::Theirs => ("--theirs", "3"),
    };
    for p in paths {
        let p = lit(p);
        let stages = git.run(&["ls-files", "-u", "-z", "--", &p])?;
        let present = stages
            .split(|b| *b == 0)
            .filter_map(|r| std::str::from_utf8(r).ok())
            .any(|r| r.split('\t').next().and_then(|m| m.split(' ').nth(2)) == Some(stage));
        if present {
            git.run(&["checkout", flag, "--", &p])?;
            git.run(&["add", "--", &p])?;
        } else {
            git.run(&["rm", "-q", "--", &p])?;
        }
    }
    Ok(())
}

/// Write the resolved text and mark the file resolved.
pub fn save(git: &Git, path: &str, text: &str) -> Result<()> {
    let abs = super::tree::resolve(git.root(), path)?;
    fs::write(abs, text)?;
    git.run(&["add", "--", &lit(path)]).map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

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

    fn commit(dir: &Path, git: &Git, text: &str, msg: &str) {
        fs::write(dir.join("f"), text).unwrap();
        git.run(&["add", "f"]).unwrap();
        git.run(&["commit", "-q", "-m", msg]).unwrap();
    }

    /// main: base → ours · feat: base → theirs (same line changed).
    fn diverged() -> (tempfile::TempDir, Git) {
        let (dir, git) = repo();
        commit(dir.path(), &git, "a\nb\nc\n", "base");
        git.run(&["checkout", "-q", "-b", "feat"]).unwrap();
        commit(dir.path(), &git, "a\nTHEIRS\nc\n", "theirs change");
        git.run(&["checkout", "-q", "main"]).unwrap();
        commit(dir.path(), &git, "a\nOURS\nc\n", "ours change");
        (dir, git)
    }

    #[test]
    fn merge_conflict_take_continue() {
        let (dir, git) = diverged();
        assert_eq!(state(&git).unwrap(), None);
        assert_eq!(merge(&git, "feat").unwrap(), Outcome::Conflict);

        let st = state(&git).unwrap().unwrap();
        assert_eq!(st.kind, OpKind::Merge);
        assert_eq!((st.ours.as_str(), st.theirs.as_str()), ("main", "feat"));
        assert_eq!(st.msg.as_deref(), Some("Merge branch 'feat'"));

        // Unresolved: continue fails with git's message, not a conflict.
        assert!(act(&git, OpKind::Merge, OpAction::Continue, None).is_err());

        take(&git, &["f".into()], Side::Theirs).unwrap();
        assert_eq!(
            fs::read_to_string(dir.path().join("f")).unwrap(),
            "a\nTHEIRS\nc\n"
        );
        let out = act(&git, OpKind::Merge, OpAction::Continue, Some("merged!")).unwrap();
        assert_eq!(out, Outcome::Done);
        assert_eq!(state(&git).unwrap(), None);
        let msg = git.text_opt(&["log", "-1", "--format=%s"]).unwrap();
        assert_eq!(msg.as_deref(), Some("merged!"));
    }

    #[test]
    fn rebase_conflict_save_continue() {
        let (_dir, git) = diverged();
        git.run(&["checkout", "-q", "feat"]).unwrap();
        assert_eq!(rebase(&git, "main").unwrap(), Outcome::Conflict);

        let st = state(&git).unwrap().unwrap();
        assert_eq!(st.kind, OpKind::Rebase);
        assert_eq!(st.ours, "main");
        assert!(st.theirs.ends_with("theirs change"), "{}", st.theirs);
        assert_eq!((st.step, st.total), (Some(1), Some(1)));

        save(&git, "f", "a\nBOTH\nc\n").unwrap();
        assert_eq!(
            act(&git, OpKind::Rebase, OpAction::Continue, None).unwrap(),
            Outcome::Done
        );
        assert_eq!(state(&git).unwrap(), None);
        let log = git
            .text_opt(&["log", "--format=%s", "-2"])
            .unwrap()
            .unwrap();
        assert_eq!(log, "theirs change\nours change");
    }

    #[test]
    fn cherry_pick_conflict_abort() {
        let (_dir, git) = diverged();
        let oid = git.text_opt(&["rev-parse", "feat"]).unwrap().unwrap();
        assert_eq!(cherry_pick(&git, &oid).unwrap(), Outcome::Conflict);
        let st = state(&git).unwrap().unwrap();
        assert_eq!(st.kind, OpKind::CherryPick);
        assert!(st.theirs.ends_with("theirs change"));
        assert!(act(&git, OpKind::CherryPick, OpAction::Skip, None).is_ok());
        assert_eq!(state(&git).unwrap(), None);

        assert_eq!(cherry_pick(&git, &oid).unwrap(), Outcome::Conflict);
        act(&git, OpKind::CherryPick, OpAction::Abort, None).unwrap();
        assert_eq!(state(&git).unwrap(), None);
    }

    #[test]
    fn modify_delete_take_deleted_side() {
        let (dir, git) = repo();
        commit(dir.path(), &git, "a\n", "base");
        git.run(&["checkout", "-q", "-b", "feat"]).unwrap();
        git.run(&["rm", "-q", "f"]).unwrap();
        git.run(&["commit", "-q", "-m", "delete"]).unwrap();
        git.run(&["checkout", "-q", "main"]).unwrap();
        commit(dir.path(), &git, "b\n", "modify");
        assert_eq!(merge(&git, "feat").unwrap(), Outcome::Conflict);
        take(&git, &["f".into()], Side::Theirs).unwrap();
        assert!(!dir.path().join("f").exists());
        assert!(git.run(&["ls-files", "-u"]).unwrap().is_empty());
    }
}
