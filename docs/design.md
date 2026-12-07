# Evolix — UI Design

Mockups (Design canvas, for review): https://claude.ai/artifact/EPBZb3n142JDcQYXspaEfQ

Screens on the canvas:
1. **Workspace — Unified diff**: sidebar (branches + file tree), changes panel, unified diff, terminal panel.
2. **Workspace — Split diff**: same shell, diff in 2 panels (before | after).
3. **Merge — Conflict resolver**: state banner, Conflicts above Changes, 3-pane resolver (ours | result | theirs).
4. **History — Log & commit** (Phase 4 preview): commit graph, commit details, commit box.

## Layout

Decided (review 2026-12-04): **compact icon rail is the default**; a toggle button at the top of the rail shows/hides the full sidebar (Branches + Files). Commit box stays at the bottom of the Changes panel.

```
┌ Title bar 40 ─ logo · repo ▾ · branch ▾ ↑↓ ············ Fetch Pull Push · ⌘K ┐
├Rail─┬ Sidebar 260 ─┬ Changes 300 ─┬ Main (diff / file / resolver / log) ──────┤
│ ◧   │ Branches     │ Staged       │ header: path · stats · Unified|Split · ‹ › │
│ ──  │ ──────────── │ Unstaged     │ code area (CodeMirror)                     │
│ ⎇ ▤ │ Files (tree) │ Untracked    │                                            │
│ ± ◷ │ (toggle)     │ [commit box] │                                            │
│ ›_  │              │              │                                            │
├─────┴──────────────┴──────────────┴────────────────────────────────────────────┤
│ Terminal panel (toggle, resizable, tabs)                                       │
├ Status bar 24 ─ branch · state · counts · encoding/eol ─────────────────────────┤
```
- Rail (44px): `◧` toggle sidebar (`Ctrl+B`) · Branches · Files · Changes · History · Terminal.
- Sidebar hidden by default; open/closed state persisted per window.
- All dividers resizable; sizes persisted per repo. Terminal toggles with ``Ctrl+` ``. Terminal panel: tabs (`+`, `×`, middle-click closes), hide button; right-click menu Copy / Paste / Select all / Clear / Kill; Ctrl+Shift+C / Ctrl+Shift+V (Cmd on macOS).
- Title bar right: search (go to file / commands), theme, settings (gear).
- Palette: centered 640px box at 10vh, input on top, rows with highlighted matches, muted detail (directory / branch info), key hint chips on the right. `Ctrl+P` files, `Ctrl+Shift+P` commands, `>` switches files → commands.
- Settings: modal 560px, sections Appearance / Diff / Git / Terminal; each row = label (+ hint) left, control right (segmented, select, checkbox, text); changes apply immediately.

## Tokens (dark — default)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0E1014` | app ground, code area |
| `--surface` | `#15181E` | panels |
| `--surface-2` | `#1B1F27` | headers, hovered rows |
| `--border` | `#262B35` | dividers |
| `--text` | `#E7E9EE` | primary text |
| `--muted` | `#9AA3B5` | secondary text (≥4.5:1 on surface) |
| `--accent` | `#5B9CFF` | selection, focus, primary action |
| `--add` / `--add-bg` | `#3FB97A` / `rgba(63,185,122,.13)` | added lines |
| `--del` / `--del-bg` | `#F2706A` / `rgba(242,112,106,.13)` | removed lines |
| `--ours` | `#5B9CFF` | merge: ours (blue) |
| `--theirs` | `#F0A94B` | merge: theirs (orange) — blue/orange, not red/green |
| `--conflict` | `#F0A94B` | conflict badges |

Type: UI **Inter 13px** (12px dense lists), code **JetBrains Mono 12.5px / 20px line**. Radius 6px. Spacing scale 4/8/12/16/24.
Light theme mirrors the same tokens (defined in `tokens.css`).

## Status badges
`M` modified (accent) · `A` added (add) · `D` deleted (del) · `R` renamed (muted) · `U` untracked (muted) · `!` conflict (conflict).

## Interaction notes
- Click file in Changes → diff in main. Double-click → open file view.
- Hover file row → stage/unstage/discard icon buttons. Space = stage toggle.
- Diff header: Unified|Split toggle (remembered), whitespace toggle, prev/next hunk (`Alt+↑/↓`), Stage hunk on hunk header.
- Merge: Continue disabled until conflicts = 0; Abort asks confirm.
- Resolver: each conflict chunk has `Use ours` / `Use theirs` / `Both` in the result pane; every conflict in the side panes has `Accept →` / `← Accept` and `Remove` (removed sides are dimmed and struck through; auto-merged changes are only highlighted); the result pane is labelled editable and hand edits survive later Accept/Remove; result pane editable; `Mark resolved` = write + `git add`.
