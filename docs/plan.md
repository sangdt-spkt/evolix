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
Known limits: status is returned whole, not streamed (fine at 1k+ rows, see 7b). Watcher limits fixed in 7b.

- Changes panel: groups **Staged / Unstaged / Untracked**, virtual list, counts.
- Actions: stage / unstage / discard per file, per group, multi-select.
- Auto refresh via file watcher (debounced, ignores `.git/objects`).
- Toggle list ⇄ tree view of changes.

## Phase 3 — Diff ◐
Code done: Rust diff engine (imara-diff 0.1 histogram (Myers above 20k lines, see 7b) on byte lines, terminators kept), hunks with configurable context (3 / whole file), ignore-whitespace, word-level ranges (UTF-16 offsets), missing-final-newline marker, sides per area (HEAD↔index, index↔worktree, ∅↔untracked, ours↔worktree for conflicts), binary / too-large (32 MB) / big-file (no highlight) states, hunk stage / unstage / discard via a generated one-hunk patch + `git apply --recount` (context taken from the side being patched). Frontend: custom virtualized diff view — Unified (no wrap, horizontal scroll) and Split (aligned pairs, filler rows, wrapping with measured rows), syntax highlight of hunk text only (Lezer `classHighlighter`), word marks, hunk header actions, prev/next hunk (Alt+↑/↓), Stage/Unstage file, auto-reload on status change, lazy chunk (13 KB).
Verified: clippy clean, 26 Rust tests pass (incl. stage → unstage → discard hunk round-trip on a real repo). Pending: manual check in the app → **review checkpoint**.
Known limits: diff compares raw bytes, so a file whose only difference is CRLF↔LF via `core.autocrlf` shows as fully changed; hunk actions are disabled for staged renames.

- Rust diff engine (imara-diff, histogram / Myers for big files), hunks + word-level ranges.
- **Unified** mode (1 panel): old lines red above, new lines green below.
- **Split** mode (2 panels): left = before, right = after, synced scroll, aligned gaps.
- Hunk navigation (prev/next), stage/unstage hunk, whitespace toggle, context lines setting.
- Large file: collapsed context, no highlight above threshold. Binary/image: metadata (images: side-by-side preview).

**→ Review checkpoint after Phase 3.**

## Phase 4 — Commit & history ◐
- Commit box (message, amend, sign-off), commit staged.
- Fetch / pull / push with progress, credential prompts handled by git (askpass).
- Log with commit graph (virtualized, lazy pages), commit details + diff of a commit.

Code done: commit box (amend prefills HEAD's message and restores the draft when turned off, sign-off, Ctrl+Enter, 72-char subject hint); Fetch (all, prune) / Pull (merge or rebase, right-click to choose) / Push (sets upstream when missing, right-click = force-with-lease) with ahead/behind counts, live progress and cancel; History view: commit list with graph lanes computed in Rust, ref badges, all-branches toggle, 400-commit pages loaded on scroll; commit details (message, author/committer, parents, files with +/−) and the diff of a file in the commit (same unified/split view); actions: checkout (detached), new branch, cherry-pick, revert, reset soft/mixed/hard (confirm; hard is red).
Verified: clippy clean, 34 Rust tests pass (graph lanes, log paging/refs/renames/binary, commit/amend/sign-off/revert/reset, push/fetch/pull against a local bare remote, progress parsing). Pending: manual check in the app.
Known limits:
- Credentials: solved in 7c (askpass dialog). Credential helpers / ssh-agent still answer first when configured.
- `--date-order` needs a full walk on repos without a commit-graph file; since 7b the app writes one in the background when the first page is slow.
- Cherry-pick / revert conflicts leave the repo mid-operation: handled by Phase 5.

## Phase 5 — Merge / rebase / cherry-pick ✅
- Detect state (`MERGE_HEAD`, `rebase-merge/`, `rebase-apply/`, `CHERRY_PICK_HEAD`); banner with Continue / Skip / Abort.
- Changes panel: **Conflicts** on top, **Changes** below.
- 3-pane resolver: left = ours (base branch), center = result (editable), right = theirs (incoming branch/commit). Per-conflict accept ours / theirs / both, prev/next conflict, mark resolved (`git add`).

Code done: state detection (merge, rebase merge/apply, cherry-pick, revert) read with every status load, with labels (branch, merged ref from `MERGE_MSG`, rebase target via `for-each-ref --points-at`, applied commit), rebase step x/y and the prepared message (prefills the commit box; Continue commits with the box's text). Start: branch menu "Merge into current…" / "Rebase current onto this…", History menu adds the same plus cherry-pick/revert through the same path; a stop on conflicts selects the first conflict. Banner: Abort (confirm), Skip (rebase/pick/revert, confirm), Continue (disabled while conflicts remain). Conflict rows: right-click "Resolve using ours / theirs". Resolver: 3-way merge computed in Rust (non-conflicting changes already applied, conflicts start as base text); 3 CodeMirror panes with highlight, scroll linked chunk by chunk; per conflict Use ours / Use theirs / Both; each conflict in the Ours and Theirs panes has Accept / Remove per side (auto-merged changes are only highlighted), so one conflict can come from ours and the next from theirs (accepting both appends theirs after ours; removing both gives the base text); the result is editable, and once a conflict is hand-edited Accept/Remove add or take out that side's text without discarding the edits; typing in a conflict also counts as handled (Ctrl+Z reopens); Alt+↑/↓ between open conflicts; Reset; Mark resolved (Ctrl+S, confirms if conflicts are still open) writes + `git add` and moves to the next conflict; unsaved results kept while browsing other files. Binary, > 8 MB and modify/delete conflicts get a "Keep ours / Keep theirs" panel.
Verified: clippy clean, 44 Rust tests pass (merge/rebase/cherry-pick stop on conflict + state + labels + take/save + continue/skip/abort, modify/delete, 3-way chunking with offsets, touching edits, both-added, index stages); region tracking and Accept/Remove checked headless (mapping, edit resolves, undo reopens, hand edits kept). Checked in the app by the user.
Known limits:
- The result starts from our own 3-way merge, not git's worktree file: edits made to the file outside the app before opening the resolver are not shown (Reset/close keeps the worktree file untouched until Mark resolved).
- Non-UTF-8 text files are treated as binary (whole-side resolution only).
- Interactive rebase (`-i`) is not started from the UI; one started in the terminal is followed by the banner.

## Phase 6 — Terminal ✅
- xterm.js (WebGL) + PTY, cwd = repo root, multiple tabs, uses user's shell.
- Status refreshes after commands (watcher).

Code done: `term.rs` runs the user's shell (`$SHELL` login shell on Unix, PowerShell on Windows) in a portable-pty PTY at the repo root (home with no repo), `TERM=xterm-256color`, `COLORTERM=truecolor`; output streams as raw bytes through a Tauri `Channel` (64 KB reads), exit code on a second channel. Panel: tabs (+, ×, middle-click closes, title from the shell's OSC title), resizable, Ctrl+` toggles (opens a first tab), hidden — not unmounted — so shells and scrollback survive; closing a tab kills its shell; closing the last hides the panel. xterm: WebGL renderer with DOM fallback, fit to the panel, 10k scrollback, ANSI palette from tokens (follows the theme), JetBrains Mono. Copy / paste: Ctrl+Shift+C / Ctrl+Shift+V (Cmd+C / Cmd+V on macOS) through `tauri-plugin-clipboard-manager` (the webview's `navigator.clipboard.readText` took 1–2 s per paste on WebKitGTK), right-click menu Copy / Paste / Select all / Clear / Kill. App shortcuts other than Ctrl+` are not taken from the shell. Repo views refresh after commands through the existing watcher. xterm loads lazily (own chunk, ~116 KB gzip).
Verified: clippy clean, 47 Rust tests pass (PTY output + exit code, typed input reaches the shell, resize + kill). Checked in the app by the user (paste latency fixed: clipboard via Rust).
Known limits:
- No flow control: a command flooding output (`yes`) is buffered by xterm, not throttled at the PTY.
- Shells are not restored after restart; tabs keep the repo they started in when switching repos.
- Each tab holds a WebGL context (browsers cap around 16); many tabs fall back to the DOM renderer.

## Phase 7 — Polish ◐
Split in steps, each reviewed in the app:
- **7a ✅ Commands & settings** — command registry (`stores/commands.ts`: features register `{id, title, key, when, run}` on import; the palette lists them and `useShortcuts` binds their keys, skipping keys from the terminal except Ctrl+`, Ctrl+Shift+`, Ctrl+Shift+P). Palette: Ctrl+Shift+P commands (fuzzy, key hints), Ctrl+P go to file (`git ls-files` cached per repo, re-listed on open; nucleo fuzzy match in Rust, top 100 with highlighted hits; `>` switches to commands), pickers for second steps (checkout / merge / rebase a branch). Shortcuts: Mod+Shift+P, Mod+P, Mod+, settings, Mod+O, Mod+B, Mod+1 changes, Mod+2 history, Mod+` / Mod+Shift+` terminal. Settings (Ctrl+, or gear): theme, code font size (diff rows follow), diff layout / whitespace / whole file, pull mode, terminal font size and shell command. Resolver: selecting lines in Ours / Theirs shows "Insert N lines at result line L" (also Ctrl+Enter) — before the result cursor's line when the cursor is at its start, else after it.
  Verified: 51 Rust tests (fuzzy ranking, limit, UTF-16 hit offsets, ls-files listing), typecheck/build, insert-lines placement headless; checked in the app.
- **7b ✅ Performance** — bench repo `scripts/bench-repo.sh` (100k files in 5.1k dirs, 30k commits with merges, 300 modified + 1000 untracked, a 200k-line file with 2k edits, 20k ignored dirs in `node_modules/`); harness `src-tauri/src/bench.rs` (see its header). Release build, warm cache:

  | Step | Before | After |
  |---|---|---|
  | status (1.3k changes) | 185 ms | same (git itself ≈ 140–190 ms) |
  | quick-open list / fuzzy query | 124 ms / 4 ms | same |
  | log first page (400) | 143 ms | same; commit-graph written in the background when a first page takes > 250 ms (here: 143 → 19 ms with one) |
  | log, scroll to row 20k | each page re-ran `git log -n skip+400` (≈ 210 ms/page deep down) | one `git log` kept open per repo: 49 pages in 92 ms |
  | diff 200k lines, 2k hunks | 1 445 ms (histogram is O(lines × changes)) | 77 ms (Myers above 20k lines) |
  | watcher (Linux) | recursive inotify: 25.3k watches incl. ignored dirs, root `.gitignore` only | 5.1k watches, set up off the open path in 178 ms; nested `.gitignore`, `info/exclude`, global excludes; new dirs picked up |

  Not changed (numbers don't call for it): status streaming (1.3k rows is one small message), blob reads via one `cat-file` process per call (small-file diff 23 ms).
  Verified: 55 Rust tests (nested ignore rules, watcher skips ignored dirs and follows new dirs, log cursor = fresh replay, commit-graph write once). Checked in the app. RAM / startup: measure on the release build in 7d.
- **7c ✅ Credentials** — `askpass.rs`: the app binary doubles as `GIT_ASKPASS` / `SSH_ASKPASS` (with `SSH_ASKPASS_REQUIRE=force`). Started by git/ssh with `EVOLIX_ASKPASS=port:token` in its env, `main` runs the helper instead of the app: it sends the prompt over a loopback socket (random 128-bit token) and prints the answer. The app emits `askpass://ask {id, kind, prompt, tag}`; the frontend shows a dialog — text (username), hidden (password / passphrase / PIN / token, empty allowed), yes/no (ssh host key, key confirm) or a toast (ssh info) — and replies with `askpass_reply`. Network jobs tag their prompts with the repo id; when the job ends (done / failed / canceled) its open prompts are cancelled and closed (`askpass://closed`). Dialogs now queue (a prompt never replaces an open dialog) and can be closed by an `AbortSignal`.
  Verified: 58 Rust tests incl. protocol round trip, bad token refused, job cancel, prompt kinds, and an end-to-end run (`git credential fill` → built app binary as helper → dialog stub). Checked in the app (dev image gained `openssh-client`).
  Known limits: OpenSSH < 8.4 ignores `SSH_ASKPASS_REQUIRE` and prompts on the terminal when the app was started from one (start it from the desktop, or use ssh-agent); answers are not saved by the app — a configured credential helper stores them after a successful auth.
- **7d ◐ Packaging & updates** — `.github/workflows/release.yml`: tag `vX.Y.Z` (must match `tauri.conf.json`) → tauri-action builds Linux (Ubuntu 22.04: AppImage, deb, rpm), macOS universal (dmg, app.tar.gz), Windows (msi, NSIS) into a **draft** release with updater signatures and `latest.json`. Auto-update: `tauri-plugin-updater` + `tauri-plugin-process`, endpoint GitHub Releases `latest/download/latest.json`; checked 5 s after start (release builds, Settings → Updates → "Check at startup"), manual "Check for updates" (palette, Settings); found → confirm with release notes → download (progress) → install → relaunch. Updater artifacts only in CI (`--config src-tauri/tauri.release.conf.json`), so local builds need no key. `scripts/version.sh X.Y.Z` bumps every version field. Not code-signed (user decision); `docs/release.md` covers keys, secrets, steps, unsigned-app notes. Startup log: "page loaded … after start".
  Measured (release build, Linux, dev container, repo reopened): page loaded in 0.26 s (was 6.7 s in the container: no D-Bus session → GTK/WebKit timeouts; `scripts/dev.sh` now wraps commands in `dbus-run-session`). Memory (PSS) after open: app 97 MB + WebKit web 123 MB + network 23 MB ≈ 245 MB. Bundles: deb 5.7 MB, AppImage 80 MB (ships WebKit), binary 12.6 MB.
  Updater key + GitHub secrets set; v0.1.0 built by the release workflow (2026-12-07). Pending: install from the release and check an update (needs a second release).
