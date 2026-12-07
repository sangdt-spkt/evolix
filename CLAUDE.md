# Evolix — Git Client UI

Desktop git client, cross-platform (Linux, macOS, Windows). Goals: fast and light on large repos and large diffs, clean UI, easy-to-maintain modular code.

Docs (read before working on a phase):
- `docs/plan.md` — phases, scope, status. **Phases 0 → 6 done; Phase 7 (polish) in progress — 7a–7c done, 7d (release + updates) in review.**
- `docs/architecture.md` — stack, module layout, IPC contract, performance rules.
- `docs/release.md` — release workflow, updater key, unsigned builds.
- `docs/design.md` — UI layout, design tokens, screens. Visual mockups: Design canvas (link in `docs/design.md`).

## Stack
- Shell: **Tauri 2** · Backend: **Rust** · Frontend: **SolidJS + TypeScript + Vite**
- File view: **CodeMirror 6** (read-only, lazy). Diff view: **custom virtualized rows** (`src/features/diff`) fed by the Rust engine, highlighted with Lezer `classHighlighter` — not `@codemirror/merge` (it re-diffs in JS). Terminal: **xterm.js** + `portable-pty`
- Git: `git` CLI for everything (porcelain ops, `cat-file` for blobs); worktree listing via the `ignore` crate. gix was considered and dropped: not needed so far, heavy compile.
- Diff: **imara-diff 0.1** (histogram; Myers above 20k lines) computed in Rust · Watcher: `notify` 8 (debounced; per-dir inotify on Linux, skips ignored dirs)
- Lists: `@tanstack/solid-virtual`

Version pins: **solid-js 1.9.x** (Solid 2 is out but its ecosystem — tanstack virtual, CodeMirror wrappers — still targets 1.x). Tauri crates `2.x` (3.0 is alpha).

## Dev environment
The dev machine runs Ubuntu 20.04, which lacks `webkit2gtk-4.1` (required by Tauri 2). Build and run **inside the Docker dev container** (Ubuntu 24.04); the window shows on the host X server.
- `scripts/dev.sh build` — build the image (once, or after editing `docker/dev.Dockerfile`)
- `scripts/dev.sh` — `npm install` + `npm run tauri dev` in the container
- `scripts/dev.sh <cmd>` — run any command in the container, e.g. `scripts/dev.sh cargo test --manifest-path src-tauri/Cargo.toml`
- `scripts/dev.sh shell` — interactive shell
- `scripts/bench-repo.sh [dir]` — large synthetic repo for benchmarks (default `~/evolix-test/big`, ~540 MB)
- `scripts/conflict-repo.sh [dir]` — throwaway repo with conflicting branches (default `~/evolix-test/mtest`; must be under `$HOME`, the only host dir the container mounts)
Frontend-only commands (`npm run check`, `npm run build`, `npx vite`) also work on the host.

## Commands
- `npm run tauri dev` — run the app in dev
- `npm run tauri build` — release bundle (local: no updater artifacts)
- `scripts/version.sh X.Y.Z` — bump the version everywhere; tag `vX.Y.Z` triggers `.github/workflows/release.yml`
- `npm run check` — typecheck frontend
- `cargo fmt --manifest-path src-tauri/Cargo.toml` (works on host)
- `cargo test --manifest-path src-tauri/Cargo.toml` — Rust tests (container)
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` (container)
- CI (`.github/workflows/ci.yml`) runs all of the above on Linux, macOS, Windows.

## Code rules
- **Heavy work lives in Rust.** Frontend only renders. Never diff, parse status or walk trees in JS.
- **One feature = one module**, on both sides (`src-tauri/src/git/status.rs` ↔ `src/features/changes/`). No cross-feature imports except through `ipc/` and `stores/` — exception: `features/diff` is the shared diff UI (`DiffBody`, `DiffTools`, `PathLabel`) used by Changes and History.
- **Names: short and meaningful.** `repo`, `stat`, `hunk`, `blob`, `oid`, `base/ours/theirs`, `sel` (selection), `opts`. No abbreviations a reader must guess (`x`, `tmp2`, `mgr`). Types are nouns (`FileStat`, `Hunk`), functions are verbs (`load_status`, `stage`).
- Files stay small: aim < 300 lines; split when a file has two reasons to change.
- Every Tauri command is `async`, returns `Result<T, AppError>`, and is registered in `src-tauri/src/cmd/mod.rs`. Frontend calls it only via typed wrappers in `src/ipc/`.
- Long jobs (status, diff, log) are **cancelable**: a newer request for the same key aborts the older one.
- Rust ↔ TS types: keep `src-tauri/src/model/*.rs` and `src/ipc/types.ts` in sync (serde `camelCase`).
- Styling: CSS modules next to the component (`Foo.module.css`, or one `<feature>.module.css` per feature) using CSS variables from `src/styles/tokens.css` only — no hard-coded colors in components.
- Solid gotchas: JSX is real DOM — never store JSX in module-level constants (use factories, see `ui/Icon.tsx`); never destructure props.
  - React to "repo changed" with `repoStore.id` (a memo), never `() => repoStore.repo()?.id` — `repo()` changes on every HEAD refresh and `on(...)` fires even when the id is equal.
  - Virtual-list rows: render with `<Show when={rows()[i]} keyed>` (or pass the accessor down); a non-keyed callback that does `const row = r()` keeps stale data.
  - Child rows get their data as props, not by indexing a global store (the store may already hold the next file while old rows unmount).
- Commands & shortcuts: add them to the registry (`register([...])` in the feature's `commands.ts`, imported by its main component) — never a new `keydown` listener for an app shortcut. Keys use `Mod` for Ctrl/Cmd.
- Keyboard: global shortcuts must skip events from the terminal (`fromTerminal(e)` in `ui/keys.ts`) — the shell owns Ctrl+B, Ctrl+O, Alt+arrows, …; only Ctrl+` is the app's.
- Overlays: use `openMenu`, `prompt`/`confirm` (queued; `secret`, `signal` to close), `notify`/`notifyError`/`attempt` — never ad-hoc popups or `alert()`.
- Git never prompts on a terminal: every git process gets the askpass env (`askpass::env()` in `git/cli.rs`); keep `GIT_TERMINAL_PROMPT=0`.
- Heavy views (CodeMirror) are `lazy()`-loaded so startup stays small.
- Global stores live in `src/stores/` and are created with `createRoot`; persisted UI state goes through `stores/persist.ts`.
- No new dependency without a reason noted in the PR/commit.

## Performance rules (see architecture.md for details)
- Lazy file tree (load a dir on expand). Virtualize every list > 100 rows.
- `git status --porcelain=v2 -z --untracked-files=all`, parsed in Rust, returned whole (stream only if numbers demand it).
- Measure before optimizing: `scripts/bench-repo.sh` + `EVOLIX_BENCH=~/evolix-test/big cargo test --release bench -- --ignored --nocapture` (container). Never walk ignored dirs; keep `git log` open between History pages.
- Large file threshold (default 5 MB / 50k lines): no syntax highlight, collapsed context. Binary/LFS: no diff, show metadata.
- Cache blobs and diffs by OID pair (LRU).
