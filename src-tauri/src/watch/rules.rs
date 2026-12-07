//! Which paths matter to the watcher: git's ignore rules (every nested
//! `.gitignore`, `info/exclude`, the global excludes file) and which `.git`
//! files map to which refresh kind.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use ignore::gitignore::{Gitignore, GitignoreBuilder};
use ignore::Match;

use super::Kind;

pub struct Rules {
    root: PathBuf,
    git_dir: PathBuf,
    /// `info/exclude`, then the global excludes file: lowest precedence.
    base: [Gitignore; 2],
    /// `.gitignore` per repo-relative dir, loaded on first use (`None` = no file).
    dirs: HashMap<PathBuf, Option<Gitignore>>,
}

impl Rules {
    pub fn new(root: &Path, git_dir: &Path) -> Self {
        let mut b = GitignoreBuilder::new(root);
        b.add(git_dir.join("info/exclude"));
        let exclude = b.build().unwrap_or_else(|_| Gitignore::empty());
        Self {
            root: root.to_owned(),
            git_dir: git_dir.to_owned(),
            base: [exclude, Gitignore::global().0],
            dirs: HashMap::new(),
        }
    }

    /// Forget a changed `.gitignore` (absolute path) so it is read again.
    pub fn reload(&mut self, file: &Path) {
        if let Some(dir) = file.parent().and_then(|d| d.strip_prefix(&self.root).ok()) {
            self.dirs.remove(dir);
        }
    }

    /// Is `rel` (repo-relative) ignored, itself or through a parent dir?
    pub fn ignored(&mut self, rel: &Path, is_dir: bool) -> bool {
        let mut cur = PathBuf::new();
        let mut parts = rel.components().peekable();
        while let Some(c) = parts.next() {
            cur.push(c);
            let last = parts.peek().is_none();
            if self.matches(&cur, if last { is_dir } else { true }) {
                return true;
            }
        }
        false
    }

    /// Do the rules ignore `rel` itself? Parents are assumed not ignored
    /// (the tree walk only descends into kept dirs). Deeper files win.
    pub fn matches(&mut self, rel: &Path, is_dir: bool) -> bool {
        let mut dir = rel.parent();
        while let Some(d) = dir {
            if let Some(g) = self.dir_rules(d) {
                let sub = rel.strip_prefix(d).unwrap_or(rel);
                match g.matched(sub, is_dir) {
                    Match::Ignore(_) => return true,
                    Match::Whitelist(_) => return false,
                    Match::None => {}
                }
            }
            dir = d.parent();
        }
        self.base.iter().any(|g| g.matched(rel, is_dir).is_ignore())
    }

    fn dir_rules(&mut self, dir: &Path) -> Option<&Gitignore> {
        let root = &self.root;
        self.dirs
            .entry(dir.to_owned())
            .or_insert_with(|| {
                let abs = root.join(dir);
                let file = abs.join(".gitignore");
                if !file.is_file() {
                    return None;
                }
                let mut b = GitignoreBuilder::new(&abs);
                b.add(file);
                b.build().ok()
            })
            .as_ref()
    }

    /// What a change at `path` (absolute) should refresh, if anything.
    pub fn classify(&mut self, path: &Path) -> Option<Kind> {
        if let Ok(rel) = path.strip_prefix(&self.git_dir) {
            let name = rel.components().next()?.as_os_str().to_string_lossy();
            return match name.as_ref() {
                "index" => Some(Kind::Index),
                "HEAD" => Some(Kind::Head),
                "refs" | "packed-refs" => Some(Kind::Refs),
                "MERGE_HEAD" | "CHERRY_PICK_HEAD" | "REVERT_HEAD" | "REBASE_HEAD"
                | "rebase-merge" | "rebase-apply" => Some(Kind::Op),
                // objects/, logs/, *.lock, FETCH_HEAD, ORIG_HEAD…: noise.
                _ => None,
            };
        }
        let rel = path.strip_prefix(&self.root).ok()?;
        if rel.as_os_str().is_empty() || rel.starts_with(".git") {
            return None;
        }
        let is_dir = path.is_dir();
        (!self.ignored(rel, is_dir)).then_some(Kind::Worktree)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn classifies_paths() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let git = root.join(".git");
        fs::create_dir_all(git.join("info")).unwrap();
        fs::create_dir_all(root.join("web/dist")).unwrap();
        fs::write(root.join(".gitignore"), "target/\n*.log\n!keep.log\n").unwrap();
        fs::write(root.join("web/.gitignore"), "dist/\n*.tmp\n").unwrap();
        fs::write(git.join("info/exclude"), "secret.txt\n").unwrap();
        let mut rules = Rules::new(root, &git);
        let mut k = |p: &str| rules.classify(&root.join(p));

        assert_eq!(k("src/main.rs"), Some(Kind::Worktree));
        assert_eq!(k("target/debug/x"), None);
        assert_eq!(k("a.log"), None);
        assert_eq!(k("keep.log"), Some(Kind::Worktree));
        assert_eq!(k("secret.txt"), None);
        // Nested .gitignore applies under its dir only.
        assert_eq!(k("web/dist/app.js"), None);
        assert_eq!(k("web/a.tmp"), None);
        assert_eq!(k("a.tmp"), Some(Kind::Worktree));
        assert_eq!(k("web/src/a.ts"), Some(Kind::Worktree));
        assert_eq!(k(".git/index"), Some(Kind::Index));
        assert_eq!(k(".git/index.lock"), None);
        assert_eq!(k(".git/HEAD"), Some(Kind::Head));
        assert_eq!(k(".git/refs/heads/main"), Some(Kind::Refs));
        assert_eq!(k(".git/MERGE_HEAD"), Some(Kind::Op));
        assert_eq!(k(".git/objects/ab/cdef"), None);
    }

    #[test]
    fn reloads_changed_gitignore() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let git = root.join(".git");
        fs::create_dir_all(&git).unwrap();
        let mut rules = Rules::new(root, &git);
        assert!(!rules.ignored(Path::new("out/a"), false));
        fs::write(root.join(".gitignore"), "out/\n").unwrap();
        rules.reload(&root.join(".gitignore"));
        assert!(rules.ignored(Path::new("out/a"), false));
    }
}
