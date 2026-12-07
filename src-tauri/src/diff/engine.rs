//! Line diff (imara-diff, histogram) → hunks with context and word ranges.

use std::hash::Hash;
use std::ops::Range;

use imara_diff::intern::{InternedInput, TokenSource};
use imara_diff::{diff, Algorithm};

use crate::model::{DiffLine, DiffOpts, Hunk, LineKind};

/// Lines keep their terminator so patches can be rebuilt byte-exact.
pub fn split_lines(buf: &[u8]) -> Vec<&[u8]> {
    let mut out = Vec::new();
    let mut start = 0;
    for (i, b) in buf.iter().enumerate() {
        if *b == b'\n' {
            out.push(&buf[start..=i]);
            start = i + 1;
        }
    }
    if start < buf.len() {
        out.push(&buf[start..]);
    }
    out
}

/// Token source over a slice we already split ourselves.
struct Toks<'a, T>(&'a [T]);

impl<'a, T: Copy + Hash + Eq> TokenSource for Toks<'a, T> {
    type Token = T;
    type Tokenizer = std::iter::Copied<std::slice::Iter<'a, T>>;
    fn tokenize(&self) -> Self::Tokenizer {
        self.0.iter().copied()
    }
    fn estimate_tokens(&self) -> u32 {
        self.0.len() as u32
    }
}

/// Above this many tokens (both sides) use Myers instead of histogram.
/// Histogram reads better but costs O(lines × changes): a 200k-line file
/// with 2k scattered edits took 1.2 s, Myers 20 ms.
const HISTOGRAM_MAX: usize = 20_000;

/// Changed regions as `(old_range, new_range)` in token indices.
pub fn regions<T: Copy + Hash + Eq>(old: &[T], new: &[T]) -> Vec<(Range<u32>, Range<u32>)> {
    let input = InternedInput::new(Toks(old), Toks(new));
    let algo = if old.len() + new.len() > HISTOGRAM_MAX {
        Algorithm::Myers
    } else {
        Algorithm::Histogram
    };
    let mut out = Vec::new();
    diff(algo, &input, |a: Range<u32>, b: Range<u32>| {
        out.push((a, b))
    });
    out
}

/// Collapse whitespace so `ignore_ws` compares lines by content only.
fn squash_ws(line: &[u8]) -> Vec<u8> {
    line.split(|b| b.is_ascii_whitespace())
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(&b' ')
}

/// A hunk in token indices (0-based), before rendering.
#[derive(Debug, Clone)]
pub struct RawHunk {
    pub old: Range<u32>,
    pub new: Range<u32>,
    /// Changed regions inside this hunk.
    pub parts: Vec<(Range<u32>, Range<u32>)>,
}

/// Group changed regions into hunks, each padded with `ctx` lines.
pub fn raw_hunks(old: &[&[u8]], new: &[&[u8]], opts: DiffOpts) -> Vec<RawHunk> {
    let parts = if opts.ignore_ws {
        let (o, n): (Vec<_>, Vec<_>) = (
            old.iter().map(|l| squash_ws(l)).collect(),
            new.iter().map(|l| squash_ws(l)).collect(),
        );
        let (o, n): (Vec<&[u8]>, Vec<&[u8]>) = (
            o.iter().map(Vec::as_slice).collect(),
            n.iter().map(Vec::as_slice).collect(),
        );
        regions(&o, &n)
    } else {
        regions(old, new)
    };

    let ctx = opts.ctx.min(u32::MAX / 4);
    let (old_n, new_n) = (old.len() as u32, new.len() as u32);
    let mut out: Vec<RawHunk> = Vec::new();
    for (a, b) in parts {
        let lo_a = a.start.saturating_sub(ctx);
        let lo_b = b.start.saturating_sub(ctx);
        let hi_a = (a.end + ctx).min(old_n);
        let hi_b = (b.end + ctx).min(new_n);
        match out.last_mut() {
            // Close enough to the previous hunk: merge.
            Some(h) if lo_a <= h.old.end => {
                h.old.end = hi_a;
                h.new.end = hi_b;
                h.parts.push((a, b));
            }
            _ => out.push(RawHunk {
                old: lo_a..hi_a,
                new: lo_b..hi_b,
                parts: vec![(a, b)],
            }),
        }
    }
    out
}

/// Render raw hunks into display lines.
pub fn render(old: &[&[u8]], new: &[&[u8]], raw: &[RawHunk]) -> Vec<Hunk> {
    raw.iter().map(|h| render_one(old, new, h)).collect()
}

fn render_one(old: &[&[u8]], new: &[&[u8]], h: &RawHunk) -> Hunk {
    let mut lines = Vec::new();
    let (mut i, mut j) = (h.old.start, h.new.start);
    let last = |k: u32, side: &[&[u8]]| k as usize + 1 == side.len();
    let ctx_line = |i: u32, j: u32| {
        line(
            LineKind::Ctx,
            Some(i),
            Some(j),
            new[j as usize],
            last(j, new),
        )
    };

    for (a, b) in &h.parts {
        while i < a.start {
            lines.push(ctx_line(i, j));
            i += 1;
            j += 1;
        }
        let dels: Vec<DiffLine> = (a.start..a.end)
            .map(|k| line(LineKind::Del, Some(k), None, old[k as usize], last(k, old)))
            .collect();
        let adds: Vec<DiffLine> = (b.start..b.end)
            .map(|k| line(LineKind::Add, None, Some(k), new[k as usize], last(k, new)))
            .collect();
        let (dels, adds) = mark_words(dels, adds);
        lines.extend(dels);
        lines.extend(adds);
        i = a.end;
        j = b.end;
    }
    while i < h.old.end && j < h.new.end {
        lines.push(ctx_line(i, j));
        i += 1;
        j += 1;
    }

    Hunk {
        old_start: hdr_start(h.old.start, h.old.len()),
        old_len: h.old.len() as u32,
        new_start: hdr_start(h.new.start, h.new.len()),
        new_len: h.new.len() as u32,
        lines,
    }
}

/// `@@` header convention: an empty range names the line *before* it.
pub fn hdr_start(start0: u32, len: usize) -> u32 {
    if len == 0 {
        start0
    } else {
        start0 + 1
    }
}

/// `last`: this is the final line of its file (only it can lack a newline).
fn line(kind: LineKind, old: Option<u32>, new: Option<u32>, raw: &[u8], last: bool) -> DiffLine {
    let no_eol = last && !raw.ends_with(b"\n");
    let body = raw.strip_suffix(b"\n").unwrap_or(raw);
    let body = body.strip_suffix(b"\r").unwrap_or(body);
    DiffLine {
        kind,
        old: old.map(|n| n + 1),
        new: new.map(|n| n + 1),
        text: String::from_utf8_lossy(body).into_owned(),
        words: Vec::new(),
        no_eol,
    }
}

const WORD_MAX_LINE: usize = 500;

/// Pair the i-th deleted line with the i-th added line and mark changed words.
fn mark_words(mut dels: Vec<DiffLine>, mut adds: Vec<DiffLine>) -> (Vec<DiffLine>, Vec<DiffLine>) {
    for (d, a) in dels.iter_mut().zip(adds.iter_mut()) {
        if d.text.len() > WORD_MAX_LINE || a.text.len() > WORD_MAX_LINE {
            continue;
        }
        let (wd, wa) = (words(&d.text), words(&a.text));
        let parts = regions(&wd, &wa);
        let changed_d: usize = parts.iter().map(|(x, _)| x.len()).sum();
        let changed_a: usize = parts.iter().map(|(_, y)| y.len()).sum();
        // Mostly rewritten lines: word marks would be noise.
        if changed_d * 10 > wd.len() * 6 && changed_a * 10 > wa.len() * 6 {
            continue;
        }
        d.words = to_utf16(&wd, parts.iter().map(|(x, _)| x.clone()));
        a.words = to_utf16(&wa, parts.iter().map(|(_, y)| y.clone()));
    }
    (dels, adds)
}

/// Words, whitespace runs, and single punctuation characters.
fn words(s: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut start = 0;
    let class = |c: char| {
        if c.is_alphanumeric() || c == '_' {
            0
        } else if c.is_whitespace() {
            1
        } else {
            2
        }
    };
    let mut prev: Option<u8> = None;
    for (i, c) in s.char_indices() {
        let k = class(c);
        if let Some(p) = prev {
            if p != k || k == 2 {
                out.push(&s[start..i]);
                start = i;
            }
        }
        prev = Some(k);
    }
    if start < s.len() {
        out.push(&s[start..]);
    }
    out
}

/// Token ranges → merged UTF-16 offset ranges.
fn to_utf16(toks: &[&str], ranges: impl Iterator<Item = Range<u32>>) -> Vec<(u32, u32)> {
    let mut offs = Vec::with_capacity(toks.len() + 1);
    let mut acc = 0u32;
    offs.push(0);
    for t in toks {
        acc += t.encode_utf16().count() as u32;
        offs.push(acc);
    }
    let mut out: Vec<(u32, u32)> = Vec::new();
    for r in ranges.filter(|r| !r.is_empty()) {
        let (a, b) = (offs[r.start as usize], offs[r.end as usize]);
        match out.last_mut() {
            Some(last) if last.1 == a => last.1 = b,
            _ => out.push((a, b)),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(a: &str, b: &str, ctx: u32) -> Vec<Hunk> {
        let (o, n) = (split_lines(a.as_bytes()), split_lines(b.as_bytes()));
        render(
            &o,
            &n,
            &raw_hunks(
                &o,
                &n,
                DiffOpts {
                    ctx,
                    ignore_ws: false,
                },
            ),
        )
    }

    #[test]
    fn splits_keeping_terminators() {
        assert_eq!(split_lines(b"a\nb\r\nc"), [&b"a\n"[..], b"b\r\n", b"c"]);
        assert!(split_lines(b"").is_empty());
    }

    #[test]
    fn one_change_with_context() {
        let h = run("1\n2\n3\n4\n5\n6\n7\n", "1\n2\n3\nX\n5\n6\n7\n", 1);
        assert_eq!(h.len(), 1);
        assert_eq!(
            (h[0].old_start, h[0].old_len, h[0].new_start, h[0].new_len),
            (3, 3, 3, 3)
        );
        let kinds: Vec<_> = h[0]
            .lines
            .iter()
            .map(|l| (l.kind, l.text.as_str()))
            .collect();
        assert_eq!(
            kinds,
            [
                (LineKind::Ctx, "3"),
                (LineKind::Del, "4"),
                (LineKind::Add, "X"),
                (LineKind::Ctx, "5")
            ]
        );
    }

    #[test]
    fn far_changes_split_near_changes_merge() {
        let a = "a\nb\nc\nd\ne\nf\ng\nh\ni\nj\n";
        assert_eq!(run(a, "A\nb\nc\nd\ne\nf\ng\nh\ni\nJ\n", 1).len(), 2);
        assert_eq!(run(a, "A\nb\nC\nd\ne\nf\ng\nh\ni\nj\n", 1).len(), 1);
    }

    #[test]
    fn detects_missing_final_newline() {
        let h = run("a\nb\n", "a\nb", 3);
        let last = h[0].lines.last().unwrap();
        assert!(last.kind == LineKind::Add && last.no_eol);
    }

    #[test]
    fn ignore_whitespace() {
        let (o, n) = (split_lines(b"a  b\nc\n"), split_lines(b"a b\nc\n"));
        assert!(raw_hunks(
            &o,
            &n,
            DiffOpts {
                ctx: 3,
                ignore_ws: true
            }
        )
        .is_empty());
        assert_eq!(raw_hunks(&o, &n, DiffOpts::default()).len(), 1);
    }

    #[test]
    fn word_ranges_in_utf16() {
        let h = run("let a = 1;\n", "let b = 1;\n", 0);
        assert_eq!(h[0].lines[0].words, [(4, 5)]);
        assert_eq!(h[0].lines[1].words, [(4, 5)]);
        // Non-BMP char before the change shifts UTF-16 offsets by 2.
        let h = run("😀 x\n", "😀 y\n", 0);
        assert_eq!(h[0].lines[1].words, [(3, 4)]);
    }
}
