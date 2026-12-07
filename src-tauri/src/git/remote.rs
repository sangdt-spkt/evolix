//! Fetch / pull / push with live progress and cancel.

use std::io::Read;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Deserialize;

use super::cli::{exec, git_err, Git};
use crate::error::{AppError, Result};
use crate::model::Progress;

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum NetOp {
    Fetch,
    Pull { rebase: bool },
    Push { force: bool },
}

/// A running network job; `cancel` kills it from another thread.
#[derive(Default)]
pub struct Job {
    child: Mutex<Option<std::process::Child>>,
    canceled: AtomicBool,
}

impl Job {
    pub fn cancel(&self) {
        self.canceled.store(true, Ordering::SeqCst);
        if let Some(c) = self.child.lock().expect("job lock").as_mut() {
            let _ = c.kill();
        }
    }
}

/// Command line for `op` on the current branch.
pub fn args(git: &Git, op: NetOp) -> Result<Vec<String>> {
    let mut a: Vec<String> = match op {
        NetOp::Fetch => vec!["fetch".into(), "--all".into(), "--prune".into()],
        NetOp::Pull { rebase } => {
            vec![
                "pull".into(),
                if rebase { "--rebase" } else { "--no-rebase" }.into(),
            ]
        }
        NetOp::Push { force } => {
            let mut a = vec!["push".into()];
            if force {
                a.push("--force-with-lease".into());
            }
            if !has_upstream(git)? {
                let branch = git
                    .text_opt(&["symbolic-ref", "--short", "-q", "HEAD"])?
                    .ok_or_else(|| {
                        AppError::Other("HEAD is detached: check out a branch to push".into())
                    })?;
                a.extend(["-u".into(), default_remote(git)?, branch]);
            }
            a
        }
    };
    a.insert(1, "--progress".into());
    Ok(a)
}

fn has_upstream(git: &Git) -> Result<bool> {
    let out = exec(
        git.root(),
        &[
            "rev-parse",
            "--abbrev-ref",
            "--symbolic-full-name",
            "@{upstream}",
        ],
    )?;
    Ok(out.status.success())
}

/// `origin` if it exists, else the only remote.
fn default_remote(git: &Git) -> Result<String> {
    let list = git.text_opt(&["remote"])?.unwrap_or_default();
    let remotes: Vec<&str> = list.lines().collect();
    if remotes.contains(&"origin") {
        return Ok("origin".into());
    }
    match remotes.as_slice() {
        [one] => Ok((*one).to_owned()),
        [] => Err(AppError::Other("this repository has no remote".into())),
        _ => Err(AppError::Other("several remotes and no upstream: set one in the terminal (git push -u <remote> <branch>)".into())),
    }
}

/// Run `args`, calling `on` for each progress update. Blocks until done.
/// `tag` (the repo id) ties credential prompts to this job.
pub fn run(
    git: &Git,
    args: &[String],
    tag: u32,
    job: &Arc<Job>,
    on: impl Fn(Progress),
) -> Result<()> {
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let mut child = git.spawn(&args, tag)?;
    let mut stderr = child.stderr.take().expect("piped stderr");
    *job.child.lock().expect("job lock") = Some(child);
    if job.canceled.load(Ordering::SeqCst) {
        job.cancel();
    }

    // git rewrites progress lines with '\r'; split on both '\r' and '\n'.
    let mut log = String::new();
    let mut line = Vec::new();
    let mut buf = [0u8; 4096];
    loop {
        let n = match stderr.read(&mut buf) {
            Ok(0) | Err(_) => break,
            Ok(n) => n,
        };
        for &b in &buf[..n] {
            if b == b'\r' || b == b'\n' {
                let text = String::from_utf8_lossy(&line).into_owned();
                line.clear();
                match parse_progress(&text) {
                    Some(p) => on(p),
                    None if !text.trim().is_empty() => {
                        log.push_str(&text);
                        log.push('\n');
                    }
                    None => {}
                }
            } else {
                line.push(b);
            }
        }
    }
    log.push_str(&String::from_utf8_lossy(&line));

    let status = job
        .child
        .lock()
        .expect("job lock")
        .take()
        .expect("child")
        .wait()?;
    if job.canceled.load(Ordering::SeqCst) {
        return Err(AppError::Other("canceled".into()));
    }
    if !status.success() {
        return Err(git_err(&args, &log));
    }
    Ok(())
}

/// "remote: Counting objects:  45% (9/20)" → { phase: "Counting objects", pct: 45 }.
fn parse_progress(line: &str) -> Option<Progress> {
    let line = line.strip_prefix("remote: ").unwrap_or(line).trim();
    let (phase, rest) = line.split_once(": ")?;
    let pct = rest
        .trim_start()
        .split('%')
        .next()?
        .trim()
        .parse::<u8>()
        .ok()?;
    Some(Progress {
        phase: phase.to_owned(),
        pct: Some(pct.min(100)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn parses_progress_lines() {
        let p = parse_progress("remote: Counting objects:  45% (9/20)").unwrap();
        assert_eq!((p.phase.as_str(), p.pct), ("Counting objects", Some(45)));
        let p =
            parse_progress("Receiving objects: 100% (20/20), 1.2 KiB | 1 MiB/s, done.").unwrap();
        assert_eq!(p.pct, Some(100));
        assert!(parse_progress("From ../origin").is_none());
        assert!(parse_progress("error: failed to push some refs").is_none());
    }

    #[test]
    fn push_fetch_pull_with_local_remote() {
        let tmp = tempfile::tempdir().unwrap();
        let bare = tmp.path().join("origin.git");
        let (a, b) = (tmp.path().join("a"), tmp.path().join("b"));
        exec(
            tmp.path(),
            &["init", "-q", "--bare", "-b", "main", "origin.git"],
        )
        .unwrap();
        for d in [&a, &b] {
            exec(
                tmp.path(),
                &["clone", "-q", bare.to_str().unwrap(), d.to_str().unwrap()],
            )
            .unwrap();
            let g = Git::new(d);
            g.run(&["config", "user.email", "t@t"]).unwrap();
            g.run(&["config", "user.name", "t"]).unwrap();
            g.run(&["checkout", "-q", "-b", "main"]).unwrap();
        }
        let (ga, gb) = (Git::new(&a), Git::new(&b));
        let job = Arc::new(Job::default());

        fs::write(a.join("f"), "1\n").unwrap();
        ga.run(&["add", "f"]).unwrap();
        ga.run(&["commit", "-q", "-m", "one"]).unwrap();
        // No upstream yet: push sets it.
        let push = args(&ga, NetOp::Push { force: false }).unwrap();
        assert_eq!(push, ["push", "--progress", "-u", "origin", "main"]);
        run(&ga, &push, 0, &job, |_| {}).unwrap();
        assert_eq!(
            args(&ga, NetOp::Push { force: true }).unwrap(),
            ["push", "--progress", "--force-with-lease"]
        );

        run(&gb, &args(&gb, NetOp::Fetch).unwrap(), 0, &job, |_| {}).unwrap();
        gb.run(&["checkout", "-q", "-B", "main", "--track", "origin/main"])
            .unwrap();
        fs::write(a.join("f"), "2\n").unwrap();
        ga.run(&["commit", "-q", "-am", "two"]).unwrap();
        run(
            &ga,
            &args(&ga, NetOp::Push { force: false }).unwrap(),
            0,
            &job,
            |_| {},
        )
        .unwrap();
        run(
            &gb,
            &args(&gb, NetOp::Pull { rebase: false }).unwrap(),
            0,
            &job,
            |_| {},
        )
        .unwrap();
        assert_eq!(fs::read_to_string(b.join("f")).unwrap(), "2\n");

        // Failure carries git's message.
        let bad = vec!["fetch".to_string(), "no-such-remote".to_string()];
        let err = run(&gb, &bad, 0, &job, |_| {}).unwrap_err().to_string();
        assert!(err.contains("no-such-remote"), "{err}");
    }
}
