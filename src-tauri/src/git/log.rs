//! Commit history (paged, with graph lanes) and single-commit details.

use std::collections::HashMap;
use std::time::Instant;

use super::cli::Git;
use super::graph::Lanes;
use crate::error::Result;
use crate::model::{Commit, CommitFile, CommitInfo, LogPage, RefLabel, RefLabelKind};

const SEP: char = '\x1f';
const END: char = '\x1e';
const FORMAT: &str = "--format=%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1e";

/// One page of history. Lanes depend on every earlier row, so the rows before
/// `skip` are replayed (cheap: no IPC, no allocation kept).
pub fn page(git: &Git, skip: usize, limit: usize, all: bool) -> Result<LogPage> {
    let started = Instant::now();
    if !all
        && git
            .text_opt(&["rev-parse", "--verify", "-q", "HEAD"])?
            .is_none()
    {
        // Unborn branch: nothing to show.
        return Ok(LogPage {
            commits: vec![],
            more: false,
            ms: 0,
        });
    }
    let max = format!("--max-count={}", skip + limit + 1);
    let mut args = vec!["log", "--date-order", "--decorate=full", FORMAT, &max];
    args.push(if all { "--all" } else { "HEAD" });
    let out = git.run(&args)?;
    let text = String::from_utf8_lossy(&out);

    let mut lanes = Lanes::default();
    let mut commits = Vec::with_capacity(limit);
    let mut more = false;
    for (i, rec) in text
        .split(END)
        .map(|r| r.trim_start_matches('\n'))
        .filter(|r| !r.is_empty())
        .enumerate()
    {
        if i >= skip + limit {
            more = true;
            break;
        }
        let Some(mut c) = parse(rec) else { continue };
        c.graph = lanes.row(&c.oid, &c.parents);
        if i >= skip {
            commits.push(c);
        }
    }
    Ok(LogPage {
        commits,
        more,
        ms: started.elapsed().as_millis() as u64,
    })
}

fn parse(rec: &str) -> Option<Commit> {
    let f: Vec<&str> = rec.splitn(8, SEP).collect();
    if f.len() < 8 {
        return None;
    }
    Some(Commit {
        oid: f[0].to_owned(),
        short: f[1].to_owned(),
        parents: f[2].split_whitespace().map(str::to_owned).collect(),
        author: f[3].to_owned(),
        email: f[4].to_owned(),
        date: f[5].parse().unwrap_or(0),
        refs: refs(f[6]),
        subject: f[7].to_owned(),
        graph: Default::default(),
    })
}

/// `%D` with `--decorate=full`: "HEAD -> refs/heads/main, refs/remotes/origin/main, tag: refs/tags/v1".
fn refs(d: &str) -> Vec<RefLabel> {
    let mut out = Vec::new();
    for part in d.split(", ").filter(|p| !p.is_empty()) {
        let (current, name) = match part.strip_prefix("HEAD -> ") {
            Some(n) => (true, n),
            None => (false, part),
        };
        let label = |name: &str, kind| RefLabel {
            name: name.to_owned(),
            kind,
            current,
        };
        if name == "HEAD" {
            out.push(label("HEAD", RefLabelKind::Head));
        } else if let Some(n) = name.strip_prefix("tag: refs/tags/") {
            out.push(label(n, RefLabelKind::Tag));
        } else if let Some(n) = name.strip_prefix("refs/heads/") {
            out.push(label(n, RefLabelKind::Local));
        } else if let Some(n) = name.strip_prefix("refs/remotes/") {
            if !n.ends_with("/HEAD") {
                out.push(label(n, RefLabelKind::Remote));
            }
        }
    }
    // Current branch first, then locals, remotes, tags.
    out.sort_by_key(|r| (!r.current, r.kind as u8));
    out
}

/// Header, message and changed files of one commit (against its first parent).
pub fn info(git: &Git, oid: &str) -> Result<CommitInfo> {
    let out = git.run(&[
        "show",
        "-s",
        "--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%cn%x1f%ct%x1f%B",
        oid,
    ])?;
    let text = String::from_utf8_lossy(&out);
    let f: Vec<&str> = text.splitn(8, SEP).collect();
    let get = |i: usize| f.get(i).copied().unwrap_or_default();
    let parents: Vec<String> = get(1).split_whitespace().map(str::to_owned).collect();
    let files = files(git, get(0), parents.first().map(String::as_str))?;
    Ok(CommitInfo {
        oid: get(0).to_owned(),
        author: get(2).to_owned(),
        email: get(3).to_owned(),
        date: get(4).parse().unwrap_or(0),
        committer: get(5).to_owned(),
        commit_date: get(6).parse().unwrap_or(0),
        message: get(7).trim_end().to_owned(),
        parents,
        files,
    })
}

fn files(git: &Git, oid: &str, parent: Option<&str>) -> Result<Vec<CommitFile>> {
    let range: Vec<&str> = match parent {
        Some(p) => vec![p, oid],
        None => vec!["--root", oid],
    };
    let run = |mode: &str| -> Result<Vec<u8>> {
        let mut args = vec!["diff-tree", "-r", "-z", "-M", "--no-commit-id", mode];
        args.extend(&range);
        git.run(&args)
    };
    let mut list = parse_names(&run("--name-status")?);
    let stats = parse_numstat(&run("--numstat")?);
    for f in &mut list {
        if let Some(&(a, r)) = stats.get(&f.path) {
            (f.added, f.removed) = (a, r);
        }
    }
    Ok(list)
}

/// `-z --name-status`: `M\0path\0` or `R100\0old\0new\0`.
fn parse_names(buf: &[u8]) -> Vec<CommitFile> {
    let mut it = buf
        .split(|&b| b == 0)
        .map(|s| String::from_utf8_lossy(s).into_owned());
    let mut out = Vec::new();
    while let Some(status) = it.next() {
        let Some(code) = status.chars().next() else {
            break;
        };
        let first = it.next().unwrap_or_default();
        let (path, old_path) = if matches!(code, 'R' | 'C') {
            (it.next().unwrap_or_default(), Some(first))
        } else {
            (first, None)
        };
        out.push(CommitFile {
            path,
            old_path,
            code,
            added: None,
            removed: None,
        });
    }
    out
}

/// `-z --numstat`: `a\tr\tpath\0` or, for renames, `a\tr\t\0old\0new\0`. `-` = binary.
fn parse_numstat(buf: &[u8]) -> HashMap<String, (Option<u32>, Option<u32>)> {
    let mut it = buf
        .split(|&b| b == 0)
        .map(|s| String::from_utf8_lossy(s).into_owned());
    let mut out = HashMap::new();
    while let Some(rec) = it.next() {
        let mut f = rec.splitn(3, '\t');
        let (Some(a), Some(r)) = (f.next(), f.next()) else {
            break;
        };
        let mut path = f.next().unwrap_or_default().to_owned();
        if path.is_empty() {
            let _old = it.next();
            path = it.next().unwrap_or_default();
        }
        out.insert(path, (a.parse().ok(), r.parse().ok()));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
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

    fn commit(dir: &std::path::Path, git: &Git, file: &str, body: &str, msg: &str) {
        fs::write(dir.join(file), body).unwrap();
        git.run(&["add", "-A"]).unwrap();
        git.run(&["commit", "-q", "-m", msg]).unwrap();
    }

    #[test]
    fn parses_refs() {
        let r = refs("HEAD -> refs/heads/main, refs/remotes/origin/main, refs/remotes/origin/HEAD, tag: refs/tags/v1");
        let names: Vec<_> = r
            .iter()
            .map(|x| (x.name.as_str(), x.kind, x.current))
            .collect();
        assert_eq!(
            names,
            [
                ("main", RefLabelKind::Local, true),
                ("origin/main", RefLabelKind::Remote, false),
                ("v1", RefLabelKind::Tag, false)
            ]
        );
        assert_eq!(refs("HEAD")[0].kind, RefLabelKind::Head);
    }

    #[test]
    fn pages_and_details() {
        let (dir, git) = repo();
        assert!(page(&git, 0, 10, false).unwrap().commits.is_empty());
        for i in 0..5 {
            commit(
                dir.path(),
                &git,
                "a.txt",
                &format!("{i}\n"),
                &format!("c{i}"),
            );
        }
        fs::rename(dir.path().join("a.txt"), dir.path().join("b.txt")).unwrap();
        commit(dir.path(), &git, "bin", "\0\x01", "rename + binary");

        let p1 = page(&git, 0, 4, false).unwrap();
        assert_eq!((p1.commits.len(), p1.more), (4, true));
        assert_eq!(p1.commits[0].subject, "rename + binary");
        assert_eq!(p1.commits[0].refs[0].name, "main");
        let p2 = page(&git, 4, 4, false).unwrap();
        assert_eq!((p2.commits.len(), p2.more), (2, false));
        assert_eq!(p2.commits[1].parents.len(), 0);

        let info = info(&git, &p1.commits[0].oid).unwrap();
        assert_eq!(info.message, "rename + binary");
        let mut files: Vec<_> = info
            .files
            .iter()
            .map(|f| (f.code, f.path.as_str(), f.added))
            .collect();
        files.sort();
        assert_eq!(files, [('A', "bin", None), ('R', "b.txt", Some(0))]);
        let root = info_root(&git, &p2.commits[1].oid);
        assert_eq!(root, [('A', "a.txt".to_string())]);
    }

    fn info_root(git: &Git, oid: &str) -> Vec<(char, String)> {
        info(git, oid)
            .unwrap()
            .files
            .into_iter()
            .map(|f| (f.code, f.path))
            .collect()
    }
}
