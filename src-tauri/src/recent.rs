//! Recently opened repositories, stored as JSON in the app config dir.

use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::error::Result;
use crate::model::RecentRepo;

const FILE: &str = "recent.json";
const MAX: usize = 20;

pub fn load(dir: &Path) -> Vec<RecentRepo> {
    fs::read(dir.join(FILE))
        .ok()
        .and_then(|buf| serde_json::from_slice(&buf).ok())
        .unwrap_or_default()
}

/// Move `root` to the front (adding it if new) and save.
pub fn touch(dir: &Path, root: &str, name: &str) -> Result<Vec<RecentRepo>> {
    let mut list = load(dir);
    list.retain(|r| r.root != root);
    list.insert(
        0,
        RecentRepo {
            root: root.to_owned(),
            name: name.to_owned(),
            opened_at: now(),
        },
    );
    list.truncate(MAX);
    save(dir, &list)?;
    Ok(list)
}

pub fn forget(dir: &Path, root: &str) -> Result<Vec<RecentRepo>> {
    let mut list = load(dir);
    list.retain(|r| r.root != root);
    save(dir, &list)?;
    Ok(list)
}

/// Write to a temp file, then rename, so a crash never leaves a broken file.
fn save(dir: &Path, list: &[RecentRepo]) -> Result<()> {
    fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("{FILE}.tmp"));
    fs::write(
        &tmp,
        serde_json::to_vec_pretty(list).expect("serialize recent"),
    )?;
    fs::rename(tmp, dir.join(FILE))?;
    Ok(())
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn touch_moves_to_front_without_duplicates() {
        let dir = tempfile::tempdir().unwrap();
        touch(dir.path(), "/a", "a").unwrap();
        touch(dir.path(), "/b", "b").unwrap();
        let list = touch(dir.path(), "/a", "a").unwrap();
        let roots: Vec<_> = list.iter().map(|r| r.root.as_str()).collect();
        assert_eq!(roots, ["/a", "/b"]);
        assert_eq!(load(dir.path()), list);
    }

    #[test]
    fn touch_caps_list() {
        let dir = tempfile::tempdir().unwrap();
        for i in 0..MAX + 5 {
            touch(dir.path(), &format!("/r{i}"), "r").unwrap();
        }
        assert_eq!(load(dir.path()).len(), MAX);
    }

    #[test]
    fn forget_removes_entry() {
        let dir = tempfile::tempdir().unwrap();
        touch(dir.path(), "/a", "a").unwrap();
        assert!(forget(dir.path(), "/a").unwrap().is_empty());
    }
}
