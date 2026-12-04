//! Worktree browsing: one directory per call (lazy tree) and file reads.

use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use ignore::WalkBuilder;

use crate::error::{AppError, Result};
use crate::model::{FileBlob, TreeEntry};

/// Files above this size or line count are shown without highlighting.
pub const BIG_BYTES: u64 = 5 * 1024 * 1024;
pub const BIG_LINES: usize = 50_000;
/// Files above this size are not loaded at all.
pub const MAX_BYTES: u64 = 64 * 1024 * 1024;

/// Join a repo-relative path onto `root`, rejecting anything that escapes it.
pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf> {
    let rel = Path::new(rel);
    let ok = rel
        .components()
        .all(|c| matches!(c, Component::Normal(_) | Component::CurDir));
    if !ok {
        return Err(AppError::Other(format!("invalid path: {}", rel.display())));
    }
    Ok(root.join(rel))
}

/// List one directory (`""` = repo root). Honors .gitignore; hides `.git`.
/// Directories first, then case-insensitive by name.
pub fn list_dir(root: &Path, dir: &str) -> Result<Vec<TreeEntry>> {
    let abs = resolve(root, dir)?;
    let walk = WalkBuilder::new(&abs)
        .max_depth(Some(1))
        .hidden(false)
        .require_git(false)
        .filter_entry(|e| e.file_name() != ".git")
        .build();

    let prefix = if dir.is_empty() {
        String::new()
    } else {
        format!("{}/", dir.trim_end_matches('/'))
    };
    let mut list = Vec::new();
    for ent in walk.filter_map(|e| e.ok()) {
        if ent.depth() == 0 {
            continue;
        }
        let name = ent.file_name().to_string_lossy().into_owned();
        let dir = ent.file_type().is_some_and(|t| t.is_dir());
        list.push(TreeEntry {
            path: format!("{prefix}{name}"),
            name,
            dir,
        });
    }
    list.sort_by(|a, b| {
        b.dir
            .cmp(&a.dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(list)
}

/// Read a worktree file for the viewer.
pub fn read_file(root: &Path, rel: &str) -> Result<FileBlob> {
    let abs = resolve(root, rel)?;
    let size = abs.metadata()?.len();
    let mut blob = FileBlob {
        path: rel.to_owned(),
        size,
        binary: false,
        big: size > BIG_BYTES,
        text: None,
    };
    if size > MAX_BYTES {
        return Ok(blob);
    }
    let mut buf = Vec::with_capacity(size as usize);
    File::open(&abs)?.read_to_end(&mut buf)?;
    if is_binary(&buf) {
        blob.binary = true;
        return Ok(blob);
    }
    let text = String::from_utf8(buf)
        .unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned());
    blob.big = blob.big || text.lines().count() > BIG_LINES;
    blob.text = Some(text);
    Ok(blob)
}

/// Same heuristic as git: a NUL byte in the first 8 KiB means binary.
pub fn is_binary(buf: &[u8]) -> bool {
    buf[..buf.len().min(8000)].contains(&0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn resolve_rejects_escape() {
        let root = Path::new("/r");
        assert!(resolve(root, "a/b.txt").is_ok());
        assert!(resolve(root, "../x").is_err());
        assert!(resolve(root, "/etc/passwd").is_err());
    }

    #[test]
    fn lists_dirs_first_and_honors_gitignore() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path();
        fs::create_dir_all(p.join(".git")).unwrap();
        fs::create_dir_all(p.join("src")).unwrap();
        fs::create_dir_all(p.join("target")).unwrap();
        fs::write(p.join(".gitignore"), "target/\n*.log\n").unwrap();
        fs::write(p.join("b.txt"), "").unwrap();
        fs::write(p.join("A.md"), "").unwrap();
        fs::write(p.join("x.log"), "").unwrap();
        fs::write(p.join("src/main.rs"), "").unwrap();

        let names: Vec<_> = list_dir(p, "")
            .unwrap()
            .into_iter()
            .map(|e| e.name)
            .collect();
        assert_eq!(names, ["src", ".gitignore", "A.md", "b.txt"]);

        let sub = list_dir(p, "src").unwrap();
        assert_eq!(sub[0].path, "src/main.rs");
    }

    #[test]
    fn reads_text_and_detects_binary() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("t.txt"), "hi\n").unwrap();
        fs::write(dir.path().join("b.bin"), [0u8, 1, 2]).unwrap();
        let t = read_file(dir.path(), "t.txt").unwrap();
        assert_eq!(t.text.as_deref(), Some("hi\n"));
        let b = read_file(dir.path(), "b.bin").unwrap();
        assert!(b.binary && b.text.is_none());
    }
}
