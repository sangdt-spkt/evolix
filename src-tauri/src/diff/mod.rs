//! File diffs (working tree areas and commits), and hunk-level stage/unstage/discard.

pub mod engine;
pub mod merge3;
pub mod patch;

use std::path::Path;
use std::time::Instant;

use crate::error::{AppError, Result};
use crate::git::blob::{self, Src};
use crate::git::tree::{is_binary, BIG_BYTES, BIG_LINES};
use crate::git::Git;
use crate::model::{Area, DiffOpts, FileDiff, HunkAction};
use engine::{raw_hunks, render, split_lines};
use patch::Base;

/// Files above this size (either side) are not diffed.
pub const MAX_BYTES: u64 = 32 * 1024 * 1024;

/// Which pair of versions a diff compares.
#[derive(Debug, Clone, Copy)]
pub enum Scope<'a> {
    /// A list in the Changes panel.
    Area(Area),
    /// A commit against its parent (`None` = root commit).
    Commit {
        oid: &'a str,
        parent: Option<&'a str>,
    },
}

/// What a diff compares. `orig` is the source path of a rename.
pub struct Target<'a> {
    pub scope: Scope<'a>,
    pub path: &'a str,
    pub orig: Option<&'a str>,
}

impl<'a> Target<'a> {
    /// (old side, new side, old path). `None` = the file doesn't exist there.
    fn sides(&self) -> (Option<Src<'a>>, Option<Src<'a>>, &str) {
        let area = match self.scope {
            Scope::Area(a) => a,
            Scope::Commit { oid, parent } => {
                return (
                    parent.map(Src::Rev),
                    Some(Src::Rev(oid)),
                    self.orig.unwrap_or(self.path),
                )
            }
        };
        match area {
            Area::Unstaged => (Some(Src::Index(0)), Some(Src::Worktree), self.path),
            Area::Staged => (
                Some(Src::Head),
                Some(Src::Index(0)),
                self.orig.unwrap_or(self.path),
            ),
            Area::Untracked => (None, Some(Src::Worktree), self.path),
            // Ours vs. the conflicted worktree file; the 3-way view is Phase 5.
            Area::Conflict => (Some(Src::Index(2)), Some(Src::Worktree), self.path),
        }
    }
}

struct Sides {
    old: Vec<u8>,
    new: Vec<u8>,
}

fn read_sides(root: &Path, t: &Target) -> Result<std::result::Result<Sides, FileDiff>> {
    let (old_src, new_src, old_path) = t.sides();
    let mut fd = FileDiff {
        path: t.path.to_owned(),
        old_path: t.orig.map(str::to_owned),
        ..Default::default()
    };
    let size = |src: Option<Src<'_>>, p: &str| -> Result<u64> {
        Ok(match src {
            Some(s) => blob::size(root, s, p)?.unwrap_or(0),
            None => 0,
        })
    };
    let (old_size, new_size) = (size(old_src, old_path)?, size(new_src, t.path)?);
    if old_size.max(new_size) > MAX_BYTES {
        fd.too_large = true;
        return Ok(Err(fd));
    }
    let read = |src: Option<Src<'_>>, p: &str| -> Result<Vec<u8>> {
        Ok(match src {
            Some(s) => blob::read(root, s, p)?.unwrap_or_default(),
            None => Vec::new(),
        })
    };
    let sides = Sides {
        old: read(old_src, old_path)?,
        new: read(new_src, t.path)?,
    };
    if is_binary(&sides.old) || is_binary(&sides.new) {
        fd.binary = true;
        return Ok(Err(fd));
    }
    Ok(Ok(sides))
}

pub fn file_diff(root: &Path, t: &Target, opts: DiffOpts) -> Result<FileDiff> {
    let started = Instant::now();
    let s = match read_sides(root, t)? {
        Ok(s) => s,
        Err(fd) => return Ok(fd),
    };
    let (old, new) = (split_lines(&s.old), split_lines(&s.new));
    let raw = raw_hunks(&old, &new, opts);
    let (mut added, mut removed) = (0, 0);
    for (a, b) in raw.iter().flat_map(|h| &h.parts) {
        removed += a.len() as u32;
        added += b.len() as u32;
    }
    Ok(FileDiff {
        path: t.path.to_owned(),
        old_path: t.orig.map(str::to_owned),
        big: s.old.len().max(s.new.len()) as u64 > BIG_BYTES
            || old.len().max(new.len()) > BIG_LINES,
        added,
        removed,
        old_total: old.len() as u32,
        new_total: new.len() as u32,
        hunks: render(&old, &new, &raw),
        ms: started.elapsed().as_millis() as u64,
        ..Default::default()
    })
}

/// Stage, unstage or discard one hunk (index into `file_diff(..).hunks`).
pub fn apply_hunk(
    git: &Git,
    root: &Path,
    t: &Target,
    opts: DiffOpts,
    idx: usize,
    action: HunkAction,
) -> Result<()> {
    let ok = matches!(
        (t.scope, action),
        (
            Scope::Area(Area::Unstaged),
            HunkAction::Stage | HunkAction::Discard
        ) | (Scope::Area(Area::Staged), HunkAction::Unstage)
    );
    if !ok || t.orig.is_some() {
        return Err(AppError::Other(
            "this hunk action is not available here".into(),
        ));
    }
    let s = read_sides(root, t)?
        .map_err(|_| AppError::Other("hunk actions need a text diff".into()))?;
    let (old, new) = (split_lines(&s.old), split_lines(&s.new));
    let raw = raw_hunks(&old, &new, opts);
    let h = raw
        .get(idx)
        .ok_or_else(|| AppError::Other("the file changed; refresh and try again".into()))?;

    let base = if action == HunkAction::Stage {
        Base::Old
    } else {
        Base::New
    };
    let patch = patch::build(t.path, &old, &new, h, base);
    let mut args = vec!["apply", "--recount", "--whitespace=nowarn"];
    match action {
        HunkAction::Stage => args.push("--cached"),
        HunkAction::Unstage => args.extend(["--cached", "-R"]),
        HunkAction::Discard => args.push("-R"),
    }
    args.push("-");
    git.run_stdin(&args, &patch).map(drop)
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

    const ORIG: &str = "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n";

    #[test]
    fn diff_and_hunk_roundtrip() {
        let (dir, git) = repo();
        let root = dir.path();
        fs::write(root.join("f.txt"), ORIG).unwrap();
        git.run(&["add", "f.txt"]).unwrap();
        git.run(&["commit", "-q", "-m", "c1"]).unwrap();
        // Two separate hunks.
        fs::write(root.join("f.txt"), "ONE\n2\n3\n4\n5\n6\n7\n8\n9\nTEN\n").unwrap();

        let opts = DiffOpts {
            ctx: 1,
            ignore_ws: false,
        };
        let unstaged = Target {
            scope: Scope::Area(Area::Unstaged),
            path: "f.txt",
            orig: None,
        };
        let d = file_diff(root, &unstaged, opts).unwrap();
        assert_eq!((d.hunks.len(), d.added, d.removed), (2, 2, 2));

        // Stage only the second hunk.
        apply_hunk(&git, root, &unstaged, opts, 1, HunkAction::Stage).unwrap();
        let staged = Target {
            scope: Scope::Area(Area::Staged),
            path: "f.txt",
            orig: None,
        };
        let s = file_diff(root, &staged, opts).unwrap();
        assert_eq!(s.hunks.len(), 1);
        assert_eq!(
            s.hunks[0]
                .lines
                .iter()
                .find(|l| l.text == "TEN")
                .map(|l| l.new),
            Some(Some(10))
        );

        // Unstage it again, then discard the first hunk from the worktree.
        apply_hunk(&git, root, &staged, opts, 0, HunkAction::Unstage).unwrap();
        assert!(file_diff(root, &staged, opts).unwrap().hunks.is_empty());
        apply_hunk(&git, root, &unstaged, opts, 0, HunkAction::Discard).unwrap();
        assert_eq!(
            fs::read_to_string(root.join("f.txt")).unwrap(),
            "1\n2\n3\n4\n5\n6\n7\n8\n9\nTEN\n"
        );
    }

    #[test]
    fn untracked_and_binary() {
        let (dir, _git) = repo();
        fs::write(dir.path().join("n.txt"), "a\nb\n").unwrap();
        fs::write(dir.path().join("b.bin"), [0u8, 1]).unwrap();
        let t = Target {
            scope: Scope::Area(Area::Untracked),
            path: "n.txt",
            orig: None,
        };
        let d = file_diff(dir.path(), &t, DiffOpts::default()).unwrap();
        assert_eq!((d.added, d.removed, d.hunks.len()), (2, 0, 1));
        let t = Target {
            scope: Scope::Area(Area::Untracked),
            path: "b.bin",
            orig: None,
        };
        assert!(
            file_diff(dir.path(), &t, DiffOpts::default())
                .unwrap()
                .binary
        );
    }
}
