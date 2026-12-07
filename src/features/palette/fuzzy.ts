/**
 * Small-list fuzzy match (commands, branches: at most a few thousand items).
 * File search runs in Rust. Returns matched char offsets and a score, or null.
 */
export function fuzzy(text: string, query: string): { score: number; hits: number[] } | null {
  const q = query.trim().toLowerCase();
  if (!q) return { score: 0, hits: [] };
  const t = text.toLowerCase();
  const hits: number[] = [];
  let score = 0;
  let from = 0;
  for (const ch of q) {
    if (ch === ' ') continue;
    const at = t.indexOf(ch, from);
    if (at < 0) return null;
    const prev = hits[hits.length - 1];
    if (prev !== undefined && at === prev + 1) score += 3; // consecutive
    if (at === 0 || /[\s/_.\-:]/.test(text[at - 1]) || (text[at] !== t[at] && text[at - 1] === t[at - 1])) score += 2; // word start
    score -= Math.min(at - from, 5) * 0.1; // gaps
    hits.push(at);
    from = at + 1;
  }
  return { score: score - text.length * 0.01, hits };
}

/** Split `text` into plain / matched runs for highlighting. */
export function runs(text: string, hits: number[]): { s: string; hit: boolean }[] {
  const set = new Set(hits);
  const out: { s: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const hit = set.has(i);
    const last = out[out.length - 1];
    if (last && last.hit === hit) last.s += text[i];
    else out.push({ s: text[i], hit });
  }
  return out;
}
