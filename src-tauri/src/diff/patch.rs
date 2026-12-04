//! Build a one-hunk patch for `git apply` (stage / unstage / discard a hunk).

use super::engine::{hdr_start, RawHunk};

/// Which side's text to use for context lines: the side the patch is
/// applied to. With `ignore_ws` the two sides' context may differ.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Base {
    /// Forward apply onto the old side (stage a worktree hunk into the index).
    Old,
    /// Reverse apply onto the new side (unstage, discard).
    New,
}

pub fn build(path: &str, old: &[&[u8]], new: &[&[u8]], h: &RawHunk, base: Base) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend_from_slice(
        format!("diff --git a/{path} b/{path}\n--- a/{path}\n+++ b/{path}\n").as_bytes(),
    );
    out.extend_from_slice(
        format!(
            "@@ -{},{} +{},{} @@\n",
            hdr_start(h.old.start, h.old.len()),
            h.old.len(),
            hdr_start(h.new.start, h.new.len()),
            h.new.len()
        )
        .as_bytes(),
    );

    let (mut i, mut j) = (h.old.start, h.new.start);
    let ctx = |out: &mut Vec<u8>, i: u32, j: u32| {
        let l = match base {
            Base::Old => old[i as usize],
            Base::New => new[j as usize],
        };
        push(out, b' ', l);
    };
    for (a, b) in &h.parts {
        while i < a.start {
            ctx(&mut out, i, j);
            i += 1;
            j += 1;
        }
        for k in a.clone() {
            push(&mut out, b'-', old[k as usize]);
        }
        for k in b.clone() {
            push(&mut out, b'+', new[k as usize]);
        }
        i = a.end;
        j = b.end;
    }
    while i < h.old.end && j < h.new.end {
        ctx(&mut out, i, j);
        i += 1;
        j += 1;
    }
    out
}

fn push(out: &mut Vec<u8>, sign: u8, line: &[u8]) {
    out.push(sign);
    out.extend_from_slice(line);
    if !line.ends_with(b"\n") {
        out.extend_from_slice(b"\n\\ No newline at end of file\n");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::diff::engine::{raw_hunks, split_lines};
    use crate::model::DiffOpts;

    #[test]
    fn builds_unified_hunk() {
        let (o, n) = (split_lines(b"a\nb\nc\n"), split_lines(b"a\nB\nc"));
        let h = &raw_hunks(
            &o,
            &n,
            DiffOpts {
                ctx: 1,
                ignore_ws: false,
            },
        )[0];
        let p = String::from_utf8(build("f.txt", &o, &n, h, Base::Old)).unwrap();
        assert_eq!(
            p,
            "diff --git a/f.txt b/f.txt\n--- a/f.txt\n+++ b/f.txt\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n\\ No newline at end of file\n"
        );
    }
}
