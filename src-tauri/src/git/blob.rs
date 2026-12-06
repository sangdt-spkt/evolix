//! Read file content at a revision (HEAD, any commit), the index, or the worktree.

use std::path::Path;

use super::cli::exec;
use super::tree::resolve;
use crate::error::Result;

/// Where to read a side of a diff from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Src<'a> {
    Head,
    /// Any commit-ish (oid, branch…).
    Rev(&'a str),
    /// Index stage 0 (normal), or 1/2/3 during a conflict (base/ours/theirs).
    Index(u8),
    Worktree,
}

/// Size in bytes, or `None` if the path doesn't exist there.
pub fn size(root: &Path, src: Src<'_>, path: &str) -> Result<Option<u64>> {
    match src {
        Src::Worktree => Ok(resolve(root, path)?.metadata().ok().map(|m| m.len())),
        _ => {
            let out = exec(root, &["cat-file", "-s", &spec(src, path)])?;
            Ok(out.status.success().then(|| {
                String::from_utf8_lossy(&out.stdout)
                    .trim()
                    .parse()
                    .unwrap_or(0)
            }))
        }
    }
}

/// Content, or `None` if the path doesn't exist there.
pub fn read(root: &Path, src: Src<'_>, path: &str) -> Result<Option<Vec<u8>>> {
    match src {
        Src::Worktree => match std::fs::read(resolve(root, path)?) {
            Ok(buf) => Ok(Some(buf)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        },
        _ => {
            let out = exec(root, &["cat-file", "blob", &spec(src, path)])?;
            Ok(out.status.success().then_some(out.stdout))
        }
    }
}

/// `HEAD:path`, `rev:path` or `:N:path`.
fn spec(src: Src<'_>, path: &str) -> String {
    match src {
        Src::Head => format!("HEAD:{path}"),
        Src::Rev(rev) => format!("{rev}:{path}"),
        Src::Index(n) => format!(":{n}:{path}"),
        Src::Worktree => unreachable!("worktree has no object spec"),
    }
}
