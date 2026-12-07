//! Quick open: list the repo's files once, then fuzzy-match them per keystroke.
//!
//! The list comes from `git ls-files` (tracked + untracked, not ignored), so
//! it is fast even on huge repos and honours every `.gitignore`. Matching uses
//! nucleo (helix's matcher) in path mode: separators and file names score high.

use nucleo_matcher::pattern::{CaseMatching, Normalization, Pattern};
use nucleo_matcher::{Config, Matcher, Utf32Str};

use crate::error::Result;
use crate::git::Git;
use crate::model::FileHit;

/// Repo-relative paths, sorted, without duplicates (unmerged files appear once per stage).
pub fn list(git: &Git) -> Result<Vec<String>> {
    let out = git.run(&[
        "ls-files",
        "-z",
        "--cached",
        "--others",
        "--exclude-standard",
    ])?;
    let mut paths: Vec<String> = out
        .split(|b| *b == 0)
        .filter(|p| !p.is_empty())
        .map(|p| String::from_utf8_lossy(p).into_owned())
        .collect();
    paths.sort_unstable();
    paths.dedup();
    Ok(paths)
}

/// Best `limit` matches for `query`, best first. An empty query lists the first paths.
pub fn find(paths: &[String], query: &str, limit: usize) -> Vec<FileHit> {
    let query = query.trim();
    if query.is_empty() {
        return paths
            .iter()
            .take(limit)
            .map(|p| FileHit {
                path: p.clone(),
                hits: Vec::new(),
            })
            .collect();
    }
    let pattern = Pattern::parse(query, CaseMatching::Smart, Normalization::Smart);
    let mut matcher = Matcher::new(Config::DEFAULT.match_paths());
    let mut buf = Vec::new();

    let mut scored: Vec<(u32, usize)> = paths
        .iter()
        .enumerate()
        .filter_map(|(i, p)| {
            let score = pattern.score(Utf32Str::new(p, &mut buf), &mut matcher)?;
            Some((score, i))
        })
        .collect();
    // Higher score first; shorter path breaks ties.
    let key = |&(s, i): &(u32, usize)| (std::cmp::Reverse(s), paths[i].len(), i);
    if scored.len() > limit {
        scored.select_nth_unstable_by_key(limit, key);
        scored.truncate(limit);
    }
    scored.sort_unstable_by_key(key);

    let mut idx = Vec::new();
    scored
        .into_iter()
        .map(|(_, i)| {
            let path = &paths[i];
            idx.clear();
            pattern.indices(Utf32Str::new(path, &mut buf), &mut matcher, &mut idx);
            idx.sort_unstable();
            idx.dedup();
            FileHit {
                path: path.clone(),
                hits: utf16_offsets(path, &idx),
            }
        })
        .collect()
}

/// Char indices → UTF-16 offsets (what JS strings index by).
fn utf16_offsets(s: &str, chars: &[u32]) -> Vec<u32> {
    let mut out = Vec::with_capacity(chars.len());
    let mut want = chars.iter().peekable();
    let mut u16_pos = 0u32;
    for (ci, c) in s.chars().enumerate() {
        match want.peek() {
            None => break,
            Some(&&w) if w as usize == ci => {
                out.push(u16_pos);
                want.next();
            }
            _ => {}
        }
        u16_pos += c.len_utf16() as u32;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paths(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn ranks_file_names_and_marks_hits() {
        let all = paths(&[
            "docs/plan.md",
            "src/features/merge/Panes.tsx",
            "src/features/diff/DiffView.tsx",
            "src-tauri/src/diff/merge3.rs",
        ]);
        let hits = find(&all, "panes", 10);
        assert_eq!(hits[0].path, "src/features/merge/Panes.tsx");
        assert_eq!(hits[0].hits.len(), 5);

        let hits = find(&all, "merge3", 10);
        assert_eq!(hits[0].path, "src-tauri/src/diff/merge3.rs");
        assert!(find(&all, "zzz", 10).is_empty());
        assert_eq!(find(&all, "", 2).len(), 2);
    }

    #[test]
    fn limit_keeps_the_best() {
        let all: Vec<String> = (0..1000)
            .map(|i| format!("dir{i}/file{i}.txt"))
            .chain(["a/target.rs".into()])
            .collect();
        let hits = find(&all, "target", 5);
        assert_eq!(hits.len(), 1);
        let hits = find(&all, "file", 5);
        assert_eq!(hits.len(), 5);
    }

    #[test]
    fn utf16_positions() {
        // 'é' is one UTF-16 unit, '😀' two.
        assert_eq!(utf16_offsets("é😀ab", &[0, 2, 3]), vec![0, 3, 4]);
    }

    #[test]
    fn lists_tracked_and_untracked_not_ignored() {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::new(dir.path());
        git.run(&["init", "-q"]).unwrap();
        std::fs::write(dir.path().join(".gitignore"), "*.log\n").unwrap();
        std::fs::write(dir.path().join("a.txt"), "a").unwrap();
        std::fs::write(dir.path().join("b.log"), "b").unwrap();
        std::fs::create_dir(dir.path().join("sub")).unwrap();
        std::fs::write(dir.path().join("sub/c.rs"), "c").unwrap();
        git.run(&["add", "a.txt"]).unwrap();
        assert_eq!(list(&git).unwrap(), vec![".gitignore", "a.txt", "sub/c.rs"]);
    }
}
