//! 3-way merge of a conflicted file's index stages (1 base, 2 ours, 3 theirs)
//! into regions for the resolver.
//!
//! Both sides are diffed against base; changes whose base ranges overlap or
//! touch form one region. A region changed on one side (or identically on
//! both) is taken; one changed differently on both sides is a conflict and
//! starts as the base text in the result.

use std::ops::Range;
use std::path::Path;

use super::engine::{regions, split_lines};
use crate::error::Result;
use crate::git::blob::{self, Src};
use crate::git::tree::is_binary;
use crate::model::{Chunk, ChunkKind, Merge3};

/// Per side; larger files are resolved whole (ours / theirs) only.
pub const MAX_EDIT: u64 = 8 * 1024 * 1024;

pub fn load(root: &Path, path: &str) -> Result<Merge3> {
    let mut m = Merge3 {
        path: path.to_owned(),
        base: None,
        ours: None,
        theirs: None,
        result: String::new(),
        chunks: Vec::new(),
        binary: false,
        big: false,
        crlf: false,
    };
    for n in 1..=3 {
        if blob::size(root, Src::Index(n), path)?.unwrap_or(0) > MAX_EDIT {
            m.big = true;
            return Ok(m);
        }
    }
    let read = |n| blob::read(root, Src::Index(n), path);
    let (base, ours, theirs) = (read(1)?, read(2)?, read(3)?);
    let texts: Vec<Option<String>> = [&base, &ours, &theirs]
        .iter()
        .map(|b| b.as_ref().and_then(|b| text(b)))
        .collect();
    let bin = |raw: &Option<Vec<u8>>, t: &Option<String>| raw.is_some() && t.is_none();
    if bin(&base, &texts[0]) || bin(&ours, &texts[1]) || bin(&theirs, &texts[2]) {
        m.binary = true;
        return Ok(m);
    }
    let [b, o, t] = <[Option<String>; 3]>::try_from(texts).expect("three stages");
    // Modify/delete: nothing to merge line by line.
    if let (Some(o), Some(t)) = (&o, &t) {
        let base = b.as_deref().unwrap_or("");
        let (o, t) = (o.as_str(), t.as_str());
        let (result, chunks) = merge(base, o, t);
        m.result = result;
        m.chunks = chunks;
        m.crlf = [base, o, t].iter().all(|s| crlf(s)) && (o.contains('\n') || t.contains('\n'));
    }
    (m.base, m.ours, m.theirs) = (b, o, t);
    Ok(m)
}

/// UTF-8 text, or `None` for binary / other encodings (editing them as text
/// would corrupt bytes).
fn text(buf: &[u8]) -> Option<String> {
    if is_binary(buf) {
        return None;
    }
    String::from_utf8(buf.to_vec()).ok()
}

/// Every `\n` is preceded by `\r`.
fn crlf(s: &str) -> bool {
    let b = s.as_bytes();
    b.iter()
        .enumerate()
        .all(|(i, c)| *c != b'\n' || (i > 0 && b[i - 1] == b'\r'))
}

/// A change on one side: base range → side range.
struct Edit {
    ours: bool,
    base: Range<u32>,
    side: Range<u32>,
}

fn delta(e: &Edit) -> i64 {
    e.side.len() as i64 - e.base.len() as i64
}

pub fn merge(base: &str, ours: &str, theirs: &str) -> (String, Vec<Chunk>) {
    let (bl, ol, tl) = (
        split_lines(base.as_bytes()),
        split_lines(ours.as_bytes()),
        split_lines(theirs.as_bytes()),
    );
    let mut edits: Vec<Edit> = regions(&bl, &ol)
        .into_iter()
        .map(|(base, side)| Edit {
            ours: true,
            base,
            side,
        })
        .chain(regions(&bl, &tl).into_iter().map(|(base, side)| Edit {
            ours: false,
            base,
            side,
        }))
        .collect();
    edits.sort_by_key(|e| (e.base.start, e.base.end));

    let mut out: Vec<u8> = Vec::with_capacity(ours.len().max(theirs.len()));
    let mut chunks = Vec::new();
    let mut lines = 0u32; // lines written to `out`
    let mut pos = 0u32; // base lines consumed
    let (mut off_o, mut off_t) = (0i64, 0i64); // side line - base line, before `pos`
    let push = |out: &mut Vec<u8>, src: &[&[u8]], r: Range<u32>| {
        for l in &src[r.start as usize..r.end as usize] {
            out.extend_from_slice(l);
        }
    };

    let mut i = 0;
    while i < edits.len() {
        // Group edits whose base ranges overlap or touch.
        let start = edits[i].base.start;
        let mut end = edits[i].base.end;
        let mut j = i + 1;
        while j < edits.len() && edits[j].base.start <= end {
            end = end.max(edits[j].base.end);
            j += 1;
        }
        let group = &edits[i..j];

        // Unchanged stretch before the group.
        push(&mut out, &bl, pos..start);
        lines += start - pos;

        let range = |is_ours: bool, off: i64| {
            let d: i64 = group.iter().filter(|e| e.ours == is_ours).map(delta).sum();
            let s = (start as i64 + off) as u32;
            s..(end as i64 + off + d) as u32
        };
        let (o, t) = (range(true, off_o), range(false, off_t));
        let changed_o = group.iter().any(|e| e.ours);
        let changed_t = group.iter().any(|e| !e.ours);
        let same = || ol[o.start as usize..o.end as usize] == tl[t.start as usize..t.end as usize];
        let kind = match (changed_o, changed_t) {
            (true, false) => ChunkKind::Ours,
            (false, true) => ChunkKind::Theirs,
            _ if same() => ChunkKind::Both,
            _ => ChunkKind::Conflict,
        };
        let taken = match kind {
            ChunkKind::Ours | ChunkKind::Both => {
                push(&mut out, &ol, o.clone());
                o.len()
            }
            ChunkKind::Theirs => {
                push(&mut out, &tl, t.clone());
                t.len()
            }
            ChunkKind::Conflict => {
                push(&mut out, &bl, start..end);
                (end - start) as usize
            }
        } as u32;
        chunks.push(Chunk {
            kind,
            base: [start, end],
            ours: [o.start, o.end],
            theirs: [t.start, t.end],
            result: [lines, lines + taken],
        });
        lines += taken;

        off_o = o.end as i64 - end as i64;
        off_t = t.end as i64 - end as i64;
        pos = end;
        i = j;
    }
    push(&mut out, &bl, pos..bl.len() as u32);

    // Built only from whole lines of valid UTF-8 inputs.
    (String::from_utf8(out).expect("utf-8 lines"), chunks)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kinds(c: &[Chunk]) -> Vec<ChunkKind> {
        c.iter().map(|c| c.kind).collect()
    }

    #[test]
    fn separate_changes_merge_cleanly() {
        let (r, c) = merge("a\nb\nc\nd\ne\n", "A\nb\nc\nd\ne\n", "a\nb\nc\nd\nE\nf\n");
        assert_eq!(r, "A\nb\nc\nd\nE\nf\n");
        assert_eq!(kinds(&c), [ChunkKind::Ours, ChunkKind::Theirs]);
        assert_eq!(c[1].theirs, [4, 6]);
        assert_eq!(c[1].ours, [4, 5]);
        assert_eq!(c[1].result, [4, 6]);
    }

    #[test]
    fn same_line_changed_is_conflict_with_base() {
        let (r, c) = merge("a\nb\nc\n", "a\nX\nY\nc\n", "a\nZ\nc\n");
        assert_eq!(r, "a\nb\nc\n");
        assert_eq!(kinds(&c), [ChunkKind::Conflict]);
        let k = &c[0];
        assert_eq!(
            (k.base, k.ours, k.theirs, k.result),
            ([1, 2], [1, 3], [1, 2], [1, 2])
        );
    }

    #[test]
    fn identical_changes_and_offsets() {
        // Ours inserts two lines at the top, so later ranges shift.
        let base = "1\n2\n3\n4\n5\n6\n";
        let ours = "0\n0\n1\n2\nX\n4\n5\n6\n";
        let theirs = "1\n2\nX\n4\n5\nT\n";
        let (r, c) = merge(base, ours, theirs);
        assert_eq!(r, "0\n0\n1\n2\nX\n4\n5\nT\n");
        assert_eq!(
            kinds(&c),
            [ChunkKind::Ours, ChunkKind::Both, ChunkKind::Theirs]
        );
        assert_eq!(c[1].ours, [4, 5]);
        assert_eq!(c[2].ours, [7, 8]);
        assert_eq!(c[2].result, [7, 8]);
    }

    #[test]
    fn both_insert_at_same_point_conflicts() {
        let (r, c) = merge("a\nb\n", "a\nO\nb\n", "a\nT\nb\n");
        assert_eq!(r, "a\nb\n");
        assert_eq!(c[0].kind, ChunkKind::Conflict);
        assert_eq!(c[0].result, [1, 1]);
        assert_eq!((c[0].ours, c[0].theirs), ([1, 2], [1, 2]));
    }

    #[test]
    fn added_on_both_sides_without_base() {
        let (r, c) = merge("", "x\n", "y\n");
        assert_eq!(r, "");
        assert_eq!(kinds(&c), [ChunkKind::Conflict]);
        assert!(crlf("a\r\nb\r\n") && !crlf("a\r\nb\n"));
    }

    #[test]
    fn load_from_index_stages() {
        use crate::git::Git;
        let dir = tempfile::tempdir().unwrap();
        let git = Git::new(dir.path());
        let f = dir.path().join("f");
        for a in [
            &["init", "-q", "-b", "main"][..],
            &["config", "user.email", "t@t"],
            &["config", "user.name", "t"],
        ] {
            git.run(a).unwrap();
        }
        let save = |text: &str, msg: &str| {
            std::fs::write(&f, text).unwrap();
            git.run(&["commit", "-qam", msg]).unwrap();
        };
        std::fs::write(&f, "a\nb\nc\n").unwrap();
        git.run(&["add", "f"]).unwrap();
        git.run(&["commit", "-qm", "base"]).unwrap();
        git.run(&["checkout", "-qb", "feat"]).unwrap();
        save("a\nT\nc\n", "t");
        git.run(&["checkout", "-q", "main"]).unwrap();
        save("O\nb\nO\n", "o");
        let _ = git.output(&["merge", "feat"]).unwrap();

        let m = load(dir.path(), "f").unwrap();
        assert_eq!(m.ours.as_deref(), Some("O\nb\nO\n"));
        assert_eq!(m.theirs.as_deref(), Some("a\nT\nc\n"));
        assert!(!m.binary && !m.big && !m.crlf);
        // Ours' changes touch theirs' on both sides: one conflict region.
        assert_eq!(kinds(&m.chunks), [ChunkKind::Conflict]);
    }
}
