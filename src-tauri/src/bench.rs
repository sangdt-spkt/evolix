//! Timings on a large repo (Phase 7b). Not run by default:
//!   scripts/bench-repo.sh            # builds ~/evolix-test/big
//!   EVOLIX_BENCH=~/evolix-test/big cargo test --release bench -- --ignored --nocapture

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use crate::diff::{self, Scope, Target};
use crate::git::{log, status, tree, Git};
use crate::model::{Area, DiffOpts};
use crate::{find, watch};

fn time<T>(label: &str, f: impl FnOnce() -> T) -> T {
    let started = Instant::now();
    let out = f();
    println!("{label:<40} {:>8.1} ms", ms(started.elapsed()));
    out
}

fn ms(d: Duration) -> f64 {
    d.as_secs_f64() * 1000.0
}

#[test]
#[ignore]
fn bench() {
    let Ok(root) = std::env::var("EVOLIX_BENCH") else {
        panic!("set EVOLIX_BENCH to a repo path");
    };
    let root = PathBuf::from(root);
    let git = Git::new(&root);
    let git_dir = git.dir().unwrap().to_owned();

    for i in 0..3 {
        let st = time(&format!("status #{i}"), || status::load(&git).unwrap());
        if i == 0 {
            println!(
                "  {} unstaged, {} untracked",
                st.unstaged.len(),
                st.untracked.len()
            );
        }
    }
    time("list_dir /", || tree::list_dir(&root, "").unwrap());
    let paths = time("files list (ls-files)", || find::list(&git).unwrap());
    println!("  {} paths", paths.len());
    for q in ["f12", "d05s3f1c", "data.txt"] {
        time(&format!("find {q:?}"), || find::find(&paths, q, 100));
    }

    let mut cur = None;
    time("log page 0 (400)", || {
        log::page(&git, &mut cur, 0, 400, false).unwrap()
    });
    let mut skip = 400;
    time("log scroll to 20k via cursor", || {
        while skip < 20_000 {
            log::page(&git, &mut cur, skip, 400, false).unwrap();
            skip += 400;
        }
    });
    time("log page at 20k, fresh", || {
        log::page(&git, &mut None, 20_000, 400, false).unwrap()
    });
    time("log page 0 --all", || {
        log::page(&git, &mut None, 0, 400, true).unwrap()
    });

    let t = |path| Target {
        scope: Scope::Area(Area::Unstaged),
        path,
        orig: None,
    };
    let d = time("diff big/data.txt (200k lines)", || {
        diff::file_diff(&root, &t("big/data.txt"), DiffOpts::default()).unwrap()
    });
    println!("  {} hunks, +{} -{}", d.hunks.len(), d.added, d.removed);
    time("diff small file", || {
        diff::file_diff(&root, &t("d000/s00/f00.c"), DiffOpts::default()).unwrap()
    });

    let n = time("watcher setup", || watch::init_count(&root, &git_dir));
    println!("  {n} dirs watched (all dirs: {})", count_dirs(&root));
}

fn count_dirs(root: &Path) -> usize {
    let mut n = 0;
    let mut stack = vec![root.to_owned()];
    while let Some(d) = stack.pop() {
        n += 1;
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
            if e.file_type().is_ok_and(|t| t.is_dir()) && e.file_name() != ".git" {
                stack.push(e.path());
            }
        }
    }
    n
}
