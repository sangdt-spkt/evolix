//! Branches and tags via `git for-each-ref` / `git switch` / `git branch`.

use super::cli::Git;
use crate::error::Result;
use crate::model::{Branch, RefKind};

const FORMAT: &str = "--format=%(refname)%00%(objectname:short)%00%(HEAD)%00\
%(upstream:short)%00%(upstream:track,nobracket)%00%(committerdate:unix)%00%(contents:subject)";

pub fn list(git: &Git) -> Result<Vec<Branch>> {
    let out = git.run(&[
        "for-each-ref",
        "--sort=refname",
        FORMAT,
        "refs/heads",
        "refs/remotes",
        "refs/tags",
    ])?;
    Ok(parse(&String::from_utf8_lossy(&out)))
}

fn parse(out: &str) -> Vec<Branch> {
    out.lines().filter_map(parse_line).collect()
}

fn parse_line(line: &str) -> Option<Branch> {
    let mut f = line.split('\0');
    let refname = f.next()?;
    let (kind, name) = split_ref(refname)?;
    // `origin/HEAD` is a pointer, not a branch.
    if kind == RefKind::Remote && name.ends_with("/HEAD") {
        return None;
    }
    let oid = f.next()?.to_owned();
    let head = f.next()? == "*";
    let upstream = Some(f.next()?).filter(|s| !s.is_empty()).map(str::to_owned);
    let (ahead, behind, gone) = parse_track(f.next()?);
    let date = f.next()?.parse().unwrap_or_default();
    let subject = f.next().unwrap_or_default().to_owned();
    Some(Branch {
        name: name.to_owned(),
        refname: refname.to_owned(),
        kind,
        oid,
        head,
        upstream,
        ahead,
        behind,
        gone,
        date,
        subject,
    })
}

fn split_ref(refname: &str) -> Option<(RefKind, &str)> {
    [
        ("refs/heads/", RefKind::Local),
        ("refs/remotes/", RefKind::Remote),
        ("refs/tags/", RefKind::Tag),
    ]
    .into_iter()
    .find_map(|(prefix, kind)| refname.strip_prefix(prefix).map(|n| (kind, n)))
}

/// `"ahead 2, behind 1"` | `"ahead 2"` | `"behind 3"` | `"gone"` | `""`.
fn parse_track(s: &str) -> (u32, u32, bool) {
    if s == "gone" {
        return (0, 0, true);
    }
    let (mut ahead, mut behind) = (0, 0);
    for part in s.split(", ") {
        if let Some(n) = part.strip_prefix("ahead ") {
            ahead = n.parse().unwrap_or_default();
        } else if let Some(n) = part.strip_prefix("behind ") {
            behind = n.parse().unwrap_or_default();
        }
    }
    (ahead, behind, false)
}

/// Check out a branch or tag.
/// - local: switch to it
/// - remote `origin/x`: switch to local `x` (creating a tracking branch if needed)
/// - tag: detached HEAD at the tag
pub fn checkout(git: &Git, name: &str, kind: RefKind) -> Result<()> {
    match kind {
        RefKind::Local => git.run(&["switch", "--no-guess", name]).map(drop),
        RefKind::Tag => {
            let target = format!("refs/tags/{name}");
            git.run(&["switch", "--detach", &target]).map(drop)
        }
        RefKind::Remote => {
            let local = name.split_once('/').map_or(name, |(_, b)| b);
            let exists = git
                .text_opt(&[
                    "rev-parse",
                    "--verify",
                    "-q",
                    &format!("refs/heads/{local}"),
                ])?
                .is_some();
            if exists {
                git.run(&["switch", "--no-guess", local]).map(drop)
            } else {
                git.run(&["switch", "-c", local, "--track", name]).map(drop)
            }
        }
    }
}

/// Create `name` at `start` (default HEAD), optionally switching to it.
pub fn create(git: &Git, name: &str, start: Option<&str>, switch: bool) -> Result<()> {
    let start = start.unwrap_or("HEAD");
    if switch {
        git.run(&["switch", "-c", name, start]).map(drop)
    } else {
        git.run(&["branch", "--", name, start]).map(drop)
    }
}

pub fn rename(git: &Git, old: &str, new: &str) -> Result<()> {
    git.run(&["branch", "-m", "--", old, new]).map(drop)
}

/// Delete a local branch. Without `force`, git refuses unmerged branches.
pub fn delete(git: &Git, name: &str, force: bool) -> Result<()> {
    let flag = if force { "-D" } else { "-d" };
    git.run(&["branch", flag, "--", name]).map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_track() {
        assert_eq!(parse_track("ahead 2, behind 1"), (2, 1, false));
        assert_eq!(parse_track("behind 3"), (0, 3, false));
        assert_eq!(parse_track("gone"), (0, 0, true));
        assert_eq!(parse_track(""), (0, 0, false));
    }

    #[test]
    fn parses_lines_and_skips_remote_head() {
        // Fields are NUL-separated; build lines with join to keep it readable.
        let line = |f: &[&str]| f.join("\0");
        let out = [
            line(&[
                "refs/heads/main",
                "abc1234",
                "*",
                "origin/main",
                "ahead 1",
                "1700000000",
                "init",
            ]),
            line(&["refs/remotes/origin/HEAD", "abc1234", " ", "", "", "0", ""]),
            line(&[
                "refs/remotes/origin/main",
                "abc1234",
                " ",
                "",
                "",
                "1700000000",
                "init",
            ]),
            line(&[
                "refs/tags/v1",
                "def5678",
                " ",
                "",
                "",
                "1700000001",
                "tag msg",
            ]),
        ]
        .join("\n");
        let out = out.as_str();
        let list = parse(out);
        assert_eq!(list.len(), 3);
        assert!(list[0].head && list[0].ahead == 1);
        assert_eq!(list[0].upstream.as_deref(), Some("origin/main"));
        assert_eq!(
            (list[1].kind, list[1].name.as_str()),
            (RefKind::Remote, "origin/main")
        );
        assert_eq!((list[2].kind, list[2].name.as_str()), (RefKind::Tag, "v1"));
    }

    #[test]
    fn create_checkout_rename_delete() {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::new(dir.path());
        for args in [
            &["init", "-q", "-b", "main"][..],
            &["config", "user.email", "t@t"],
            &["config", "user.name", "t"],
            &["commit", "-q", "--allow-empty", "-m", "c1"],
        ] {
            git.run(args).unwrap();
        }
        create(&git, "feat", None, true).unwrap();
        let names = |g: &Git| {
            list(g)
                .unwrap()
                .into_iter()
                .map(|b| (b.name, b.head))
                .collect::<Vec<_>>()
        };
        assert_eq!(names(&git), [("feat".into(), true), ("main".into(), false)]);

        checkout(&git, "main", RefKind::Local).unwrap();
        rename(&git, "feat", "feat2").unwrap();
        delete(&git, "feat2", false).unwrap();
        assert_eq!(names(&git), [("main".into(), true)]);
    }
}
