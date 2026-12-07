//! Working tree status from `git status --porcelain=v2 -z`.
//! Format: <https://git-scm.com/docs/git-status#_porcelain_format_version_2>

use std::time::Instant;

use super::cli::Git;
use crate::error::Result;
use crate::model::{Change, Status};

pub fn load(git: &Git) -> Result<Status> {
    let t = Instant::now();
    let out = git.run(&[
        "status",
        "--porcelain=v2",
        "--branch",
        "-z",
        "--untracked-files=all",
        "--ignore-submodules=dirty",
    ])?;
    let mut st = parse(&out);
    st.op = super::op::state(git)?;
    st.ms = t.elapsed().as_millis() as u64;
    Ok(st)
}

pub fn parse(out: &[u8]) -> Status {
    let mut st = Status::default();
    // Records are NUL-terminated; a rename record is followed by one extra
    // NUL field holding the original path.
    let mut recs = out
        .split(|b| *b == 0)
        .map(|r| String::from_utf8_lossy(r).into_owned());

    while let Some(rec) = recs.next() {
        let Some((tag, rest)) = rec.split_once(' ') else {
            continue;
        };
        match tag {
            "#" => header(&mut st, rest),
            "1" => {
                // XY sub mH mI mW hH hI path
                if let Some(f) = fields(rest, 8) {
                    push_xy(&mut st, f[0], f[7], None);
                }
            }
            "2" => {
                // XY sub mH mI mW hH hI Xscore path, then origPath
                if let Some(f) = fields(rest, 9) {
                    let orig = recs.next();
                    push_xy(&mut st, f[0], f[8], orig);
                }
            }
            "u" => {
                // XY sub m1 m2 m3 mW h1 h2 h3 path
                if let Some(f) = fields(rest, 10) {
                    st.conflicts.push(Change {
                        path: f[9].to_owned(),
                        orig: None,
                        code: 'U',
                        xy: Some(f[0].to_owned()),
                    });
                }
            }
            "?" => st.untracked.push(Change {
                path: rest.to_owned(),
                orig: None,
                code: '?',
                xy: None,
            }),
            _ => {}
        }
    }
    st
}

/// Split into `n` fields; the last one (a path) may contain spaces.
fn fields(s: &str, n: usize) -> Option<Vec<&str>> {
    let f: Vec<&str> = s.splitn(n, ' ').collect();
    (f.len() == n).then_some(f)
}

fn header(st: &mut Status, rest: &str) {
    let Some((key, val)) = rest.split_once(' ') else {
        return;
    };
    match key {
        "branch.oid" if val != "(initial)" => st.oid = Some(val.chars().take(7).collect()),
        "branch.head" if val != "(detached)" => st.branch = Some(val.to_owned()),
        "branch.upstream" => st.upstream = Some(val.to_owned()),
        "branch.ab" => {
            // "+a -b"
            for part in val.split(' ') {
                if let Some(n) = part.strip_prefix('+') {
                    st.ahead = n.parse().unwrap_or_default();
                } else if let Some(n) = part.strip_prefix('-') {
                    st.behind = n.parse().unwrap_or_default();
                }
            }
        }
        _ => {}
    }
}

/// X = index (staged) side, Y = worktree (unstaged) side; `.` = unchanged.
fn push_xy(st: &mut Status, xy: &str, path: &str, orig: Option<String>) {
    let mut c = xy.chars();
    let (x, y) = (c.next().unwrap_or('.'), c.next().unwrap_or('.'));
    if x != '.' {
        st.staged.push(Change {
            path: path.to_owned(),
            orig: orig.clone(),
            code: x,
            xy: None,
        });
    }
    if y != '.' {
        // The rename lives in the index; the worktree side is a plain change.
        st.unstaged.push(Change {
            path: path.to_owned(),
            orig: None,
            code: y,
            xy: None,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn z(recs: &[&str]) -> Vec<u8> {
        let mut out = recs.join("\0").into_bytes();
        out.push(0);
        out
    }

    #[test]
    fn parses_headers() {
        let st = parse(&z(&[
            "# branch.oid 0123456789abcdef",
            "# branch.head main",
            "# branch.upstream origin/main",
            "# branch.ab +2 -1",
        ]));
        assert_eq!(st.oid.as_deref(), Some("0123456"));
        assert_eq!(st.branch.as_deref(), Some("main"));
        assert_eq!(st.upstream.as_deref(), Some("origin/main"));
        assert_eq!((st.ahead, st.behind), (2, 1));
    }

    #[test]
    fn parses_entries() {
        let st = parse(&z(&[
            "# branch.oid (initial)",
            "# branch.head (detached)",
            "1 MM N... 100644 100644 100644 aaa bbb src/a b.rs",
            "1 A. N... 000000 100644 100644 000 ccc new.txt",
            "1 .D N... 100644 100644 000000 ddd ddd gone.txt",
            "2 R. N... 100644 100644 100644 eee eee R100 dst.rs",
            "src.rs",
            "u UU N... 100644 100644 100644 100644 h1 h2 h3 both.rs",
            "? untracked dir/file.txt",
        ]));
        assert!(st.oid.is_none() && st.branch.is_none());
        let staged: Vec<_> = st
            .staged
            .iter()
            .map(|c| (c.code, c.path.as_str()))
            .collect();
        assert_eq!(
            staged,
            [('M', "src/a b.rs"), ('A', "new.txt"), ('R', "dst.rs")]
        );
        assert_eq!(st.staged[2].orig.as_deref(), Some("src.rs"));
        let unstaged: Vec<_> = st
            .unstaged
            .iter()
            .map(|c| (c.code, c.path.as_str()))
            .collect();
        assert_eq!(unstaged, [('M', "src/a b.rs"), ('D', "gone.txt")]);
        assert_eq!(st.conflicts[0].xy.as_deref(), Some("UU"));
        assert_eq!(st.untracked[0].path, "untracked dir/file.txt");
    }
}
