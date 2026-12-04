# Evolix — Plan

Decisions (confirmed 2026-12-04): Tauri 2 · SolidJS · Linux + macOS + Windows · build Phase 0 → 3 first, then review · include commit, push/pull, log/graph.

Status legend: ☐ todo · ◐ in progress · ☑ done

## Phase 0 — Scaffold ☑
Done: project scaffold, Docker dev container, app shell (rail + toggle sidebar, changes panel, main, terminal panel, status bar), resizable panes persisted, open repo + recent repos + reopen last, dark/light tokens, typed IPC + `AppError`, shortcuts (Ctrl+B, Ctrl+`, Ctrl+O), CI workflow, app icons.
Verified: app runs from the dev container (2026-12-04).

- Tauri 2 + Solid + TS + Vite project, Rust workspace layout per `architecture.md`.
- App shell: title bar, sidebar, main area, bottom panel; resizable split panes (sizes persisted).
- Open repo (dialog), recent repos list, repo switcher.
- Design tokens (`tokens.css`), dark + light theme, icon set (Lucide, inline SVG).
- `AppError`, typed IPC layer, logging (`tracing`).
- CI: build on Linux/macOS/Windows, clippy, typecheck.

## Phase 1 — Browse repo ◐
Code done: branch list (local / remotes grouped / tags, ahead-behind, gone), checkout (double-click; remote → tracking branch; tag → detached), context menu (checkout, new branch from here, rename, delete with force option, copy name), lazy virtualized file tree honoring .gitignore with filter, read-only CodeMirror viewer (lazy-loaded languages, big-file plain mode, binary/too-large states), toasts + dialogs + context menu infra.
Verified: clippy clean, 12 Rust tests pass (2026-12-04). Pending: manual check in the app.

- Branches panel: local, remote, tags; HEAD marker; ahead/behind counts; checkout (double-click), create, rename, delete.
- File tree: lazy loading per directory, ignore `.git`, file icons, filter box.
- File viewer: CodeMirror read-only, syntax highlight by extension, large-file fallback.

## Phase 2 — Working changes ◐
Code done: `git status --porcelain=v2 --branch -z` parser (renames, conflicts, paths with spaces), groups Conflicts / Staged / Unstaged / Untracked in one virtualized list, list ⇄ tree mode (compressed dirs), stage / unstage / discard per file, multi-select (Ctrl/Shift), per group, context menu, keyboard (↑↓, Space stage toggle, Delete discard, Enter open), literal pathspecs via stdin (no glob surprises, no arg-length limit), unstage on unborn branch, file watcher (notify, 150 ms debounce, .gitignore-aware, classifies worktree / index / head / refs / op) driving status, branch and tree refresh, refresh on focus, status counts + timing in the status bar.
Verified: clippy clean, 17 Rust tests pass. Pending: manual check in the app.
Known limits: watcher ignores nested .gitignore files and still registers inotify watches inside ignored dirs (e.g. node_modules) — revisit in Phase 7 benchmarks; status is returned whole, not streamed.

- Changes panel: groups **Staged / Unstaged / Untracked**, virtual list, counts.
- Actions: stage / unstage / discard per file, per group, multi-select.
- Auto refresh via file watcher (debounced, ignores `.git/objects`).
- Toggle list ⇄ tree view of changes.

## Phase 3 — Diff ☐
- Rust diff engine (imara-diff, histogram), hunks + word-level ranges.
- **Unified** mode (1 panel): old lines red above, new lines green below.
- **Split** mode (2 panels): left = before, right = after, synced scroll, aligned gaps.
- Hunk navigation (prev/next), stage/unstage hunk, whitespace toggle, context lines setting.
- Large file: collapsed context, no highlight above threshold. Binary/image: metadata (images: side-by-side preview).

**→ Review checkpoint after Phase 3.**

## Phase 4 — Commit & history ☐
- Commit box (message, amend, sign-off), commit staged.
- Fetch / pull / push with progress, credential prompts handled by git (askpass).
- Log with commit graph (virtualized, lazy pages), commit details + diff of a commit.

## Phase 5 — Merge / rebase / cherry-pick ☐
- Detect state (`MERGE_HEAD`, `rebase-merge/`, `rebase-apply/`, `CHERRY_PICK_HEAD`); banner with Continue / Skip / Abort.
- Changes panel: **Conflicts** on top, **Changes** below.
- 3-pane resolver: left = ours (base branch), center = result (editable), right = theirs (incoming branch/commit). Per-conflict accept ours / theirs / both, prev/next conflict, mark resolved (`git add`).

## Phase 6 — Terminal ☐
- xterm.js (WebGL) + PTY, cwd = repo root, multiple tabs, uses user's shell.
- Status refreshes after commands (watcher).

## Phase 7 — Polish ☐
- Benchmark on large repos (linux kernel, chromium): status time, diff time, RAM.
- Keyboard shortcuts, command palette, settings.
- Packaging: AppImage/deb, dmg, msi; auto-update.
