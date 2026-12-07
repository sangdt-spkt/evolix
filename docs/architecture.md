# Evolix — Architecture

## Overview

```
┌──────────────── Frontend (SolidJS · CodeMirror 6 · xterm.js) ───────────────┐
│ features/*  →  stores/*  →  ipc/* (typed invoke + Channel)                   │
└────────────────────────────── Tauri IPC ─────────────────────────────────────┘
┌──────────────────────────────── Rust core ──────────────────────────────────┐
│ cmd/*  (thin Tauri commands)                                                 │
│   → git/*   (CLI runner)   diff/*  (imara-diff)                              │
│   → watch/* (notify)   pty/* (portable-pty)   cache/* (LRU by oid)           │
└──────────────────────────────────────────────────────────────────────────────┘
```

Rule: `cmd/` holds no logic — it validates input, calls a domain module, maps errors.

## Layout

```
src-tauri/src/
  main.rs            entry
  lib.rs             builder, plugin + command registration
  error.rs           AppError (thiserror) → serialized to { code, msg }
  state.rs           AppState: open repos, job registry, caches
  model/             serde types shared with TS (camelCase)
    repo.rs  stat.rs  diff.rs  branch.rs  tree.rs  log.rs  op.rs
  git/
    cli.rs           run `git` (env: no prompt, no optional locks, `GIT_EDITOR=:`; cached git dir)
    repo.rs          discover repo root, read HEAD
    branch.rs        list/checkout/create/delete
    tree.rs          list one worktree directory (`ignore` crate, honors .gitignore), read file, path safety
    blob.rs          read a side: HEAD:path / rev:path / :N:path (`git cat-file`) or worktree file
    status.rs        porcelain v2 parser → Status { staged, unstaged, untracked, conflicts, branch, ahead/behind }
    stage.rs         stage/unstage/discard via `--pathspec-from-file` on stdin (hunks: P3)
    log.rs           log pages (`--date-order`, refs from `%D`), commit info + changed files (`diff-tree -z`)
    graph.rs         lane assignment → per-row segments (top half / bottom half) for the commit graph
    commit.rs        commit (message on stdin), amend/sign-off, reset, detached checkout
    remote.rs        fetch/pull/push: `--progress` parsed from stderr, cancel via `Job` (kills the child)
    op.rs            merge/rebase/cherry-pick/revert: state from git-dir marker files (+ labels, step, MERGE_MSG),
                     start (a stop on `CONFLICT` is `Outcome::Conflict`, not an error), continue/skip/abort,
                     take a whole side (`checkout --ours/--theirs` + add, or `rm`), save a result + add
  diff/
    mod.rs           Scope (working-tree area | commit vs parent) → sides, file_diff, apply_hunk
    engine.rs        imara-diff → raw hunks (token ranges) → rendered hunks + word ranges
    patch.rs         one-hunk patch for `git apply`
    merge3.rs        3-way merge of index stages 1/2/3: both sides diffed against base, overlapping/touching
                     edits grouped into chunks (ours | theirs | both | conflict); conflicts start as base text
  watch/             notify watcher per repo, 150 ms debounce; Linux: one inotify watch per non-ignored dir (walk on the watcher thread, new dirs added), macOS/Windows: native recursive; `start(root, gitDir, emit)` — `cmd/repo.rs` emits `repo://changed { repoId, kinds }`
    rules.rs         git ignore rules (nested `.gitignore`, `info/exclude`, global) + path → kind
  bench.rs           (test only) timings on a large repo, see `scripts/bench-repo.sh`
  find.rs            quick open: `git ls-files` (tracked + untracked, not ignored) + nucleo fuzzy match → top N with UTF-16 hit offsets
  askpass.rs         credential prompts: app binary = GIT_ASKPASS/SSH_ASKPASS helper (`main` → `askpass::helper()`), loopback socket + token, `askpass://ask` / `askpass://closed` events
  term.rs            PTY per terminal tab (portable-pty): user's shell ($SHELL login / PowerShell) at the repo root,
                     reader thread → raw bytes, wait thread → drop PTY, drain, exit code; write / resize / kill
  cache/mod.rs       LRU (blob, diff) keyed by oid pair
  cmd/
    mod.rs  repo.rs  branch.rs  tree.rs  status.rs  diff.rs  log.rs  commit.rs  op.rs  remote.rs  term.rs

  recent.rs          recent repos list (app config dir, atomic write)

src/
  main.tsx  App.tsx
  ipc/               core.ts (typed `call`, AppError) + one wrapper file per domain + types.ts
  stores/            repo ui persist branches files status diff log commit net op term toast sync
                     commands (registry: palette + shortcuts) palette (open mode)
  features/
    shell/           TitleBar, NetButtons (fetch/pull/push + progress), Rail, Sidebar, StatusBar, layout
    branches/        BranchList
    tree/            FileTree (lazy), FileView
    changes/         ChangesPanel, ChangeRow, rows.ts, actions.ts, CommitBox
    diff/            shared diff UI (used by Changes and History): DiffBody, DiffTools, PathLabel, UnifiedView, SplitView,
                     HunkHeader, Code, rows.ts, highlight.ts, nav.ts; DiffView = the Changes-side header + body
    merge/           OpBanner (state + Continue/Skip/Abort), Resolver (loads Merge3; TakePanel for binary/big/
                     modify-delete), Panes (3 CodeMirror views, drafts kept per file), regions.ts (result regions:
                     StateField mapped through edits; per-side state open/used/dropped, text rebuilt from accepted
                     sides; undoable), decos.ts (conflict bars in result, Accept/Remove bars in side panes, which
                     mirror the result's regions), sync.ts (scroll link by chunk)
    history/         HistoryView, LogList, Graph (SVG per row), Refs, CommitDetail, actions.ts
    palette/         Palette (commands, go to file, pickers), fuzzy.ts (small lists; files are matched in Rust)
    settings/        Settings dialog (writes the persisted `ui` store)
    terminal/        TermPanel (tabs, hidden not unmounted when toggled off; lazy chunk), TermView (xterm + fit + WebGL
                     with DOM fallback, one PTY, copy/paste, context menu), theme.ts (xterm theme from tokens)
  ui/                format.ts (dates), Button, IconButton, Resizer, Icon, Menu (context menu host), Dialog (prompt/confirm host), Toasts
  editor/            theme.ts (CSS-var colors), lang.ts (lazy language-data), Viewer.tsx (read-only)
  styles/            tokens.css, base.css
```

## IPC contract (Phase 0–6)

| Command | In | Out |
|---|---|---|
| `repo_open` | `path` | `RepoInfo { id, root, name, head: Head }` (also updates recent list) |
| `repo_close` | `repoId` | `()` |
| `repo_head` | `repoId` | `Head { branch?, oid?, detached }` |
| `recent_list` / `recent_forget` | — / `root` | `RecentRepo[]` |
| `branch_list` | `repoId` | `Branch[]` |
| `branch_checkout` | `repoId, name, kind` | `()` |
| `tree_list` | `repoId, dir` | `TreeEntry[]` (one level) |
| `file_read` | `repoId, path` | `FileBlob { path, size, binary, big, text? }` (rev reads: P3) |
| `branch_create` / `branch_rename` / `branch_delete` | `repoId, name, start?, switch` / `old, new` / `name, force` | `()` |
| `status_load` | `repoId` | `Status` (whole, incl. `op: OpState { kind, ours, theirs, step?, total?, msg? }?`; streaming deferred until benchmarks show a need) |
| `stage` / `unstage` | `repoId, paths[]` | `()` |
| `discard` | `repoId, area, paths[]` | `()` — `untracked` deletes files (`git clean`), else `git restore --worktree` |
| `diff_file` | `repoId, area, path, orig?, opts { ctx, ignoreWs }` | `FileDiff { hunks[{ oldStart, oldLen, newStart, newLen, lines[{ kind, old, new, text, words, noEol }] }], added, removed, binary, tooLarge, big, ms }` |
| `diff_hunk` | `repoId, area, path, orig?, opts, hunk, action: stage\|unstage\|discard` | `()` — recomputes the diff, builds a one-hunk patch, `git apply --recount [--cached] [-R]` |
| `diff_commit_file` | `repoId, oid, parent?, path, orig?, opts` | `FileDiff` (commit vs first parent; no parent = root) |
| `log_page` | `repoId, skip, limit, all` | `LogPage { commits[{ oid, short, parents, author, email, date, subject, refs[{ name, kind, current }], graph { col, top, bottom, merge } }], more, ms }` — one `git log` per repo stays open between pages (`log::Cursor` in `AppState`); `skip = 0` or a gap restarts it, replaying rows before `skip` for lanes. A first page > 250 ms writes `.git/objects/info/commit-graph` in the background (once) |
| `commit_info` | `repoId, oid` | `CommitInfo { oid, parents, author, email, date, committer, commitDate, message, files[{ path, oldPath, code, added?, removed? }] }` |
| `commit_create` | `repoId, msg, amend, signoff` | short oid |
| `commit_head_message` | `repoId` | `string?` (prefill amend) |
| `commit_checkout` | `repoId, oid` | `()` |
| `commit_reset` | `repoId, oid, mode: soft\|mixed\|hard` | `()` |
| `op_merge` / `op_rebase` | `repoId, rev` | `Outcome: done\|conflict` |
| `op_cherry_pick` / `op_revert` | `repoId, oid` | `Outcome` — merges use `-m 1` |
| `op_act` | `repoId, kind: merge\|rebase\|cherryPick\|revert, action: continue\|skip\|abort, msg?` | `Outcome` — `msg` replaces `MERGE_MSG` (not for rebase) |
| `conflict_load` | `repoId, path` | `Merge3 { path, base?, ours?, theirs?, result, chunks[{ kind, base, ours, theirs, result }], binary, big, crlf }` — ranges are `[start, end)` lines |
| `conflict_save` | `repoId, path, text` | `()` — write + `git add` |
| `conflict_take` | `repoId, paths[], side: ours\|theirs` | `()` |
| `net_run` | `repoId, op: { kind: fetch } \| { kind: pull, rebase } \| { kind: push, force }, onProgress: Channel<Progress { phase, pct? }>` | `()` — one job per repo; push without upstream adds `-u <origin\|only remote> <branch>` |
| `net_cancel` | `repoId` | `()` — kills the running job (`canceled` error); its open credential prompts are cancelled |
| `askpass_reply` | `id, value: string \| null` | `()` — answers a credential prompt (`null` = cancel) |
| `files_find` | `repoId, query, limit, fresh` | `FileHit[]` (`path`, `hits` UTF-16 offsets) — `fresh` re-lists the files |
| `term_open` | `repoId?, shell?, cols, rows, onData: Channel<ArrayBuffer>, onExit: Channel<number \| null>` | `u32` PTY id — shell at the repo root (home if none); output streams as raw bytes |
| `term_write` | `id, data` | `()` — keyboard input / paste |
| `term_resize` | `id, cols, rows` | `()` |
| `term_close` | `id` | `()` — kills the shell; `onExit` still fires |

Updates: `src/stores/update.ts` (`@tauri-apps/plugin-updater` `check` / `downloadAndInstall`, `plugin-process` `relaunch`); release flow in `docs/release.md`.

Events: `askpass://ask { id, kind: text|secret|confirm|info, prompt, tag }` / `askpass://closed ids[]` (`src/stores/askpass.ts` → `ui/Dialog` prompt/confirm). `repo://changed { repoId, kinds: (worktree|index|head|refs|op)[] }` from the watcher, routed by `src/stores/sync.ts`: status on worktree/index/head/op, HEAD + branches + history (if visible, else marked stale) on head/refs, file tree on worktree (sidebar open).

## Performance rules
1. **Status**: `git status --porcelain=v2 -z --untracked-files=all` (honors fsmonitor/untracked cache). Parsed in Rust, returned whole (1.3k rows in one message is cheap — see plan 7b numbers); stream only if a real repo shows a need.
2. **Cancel**: job registry keyed by `(repoId, kind, key)`; new job kills the old child process.
3. **Tree**: one directory per call; worktree listing respects `.gitignore` via `ignore` crate.
4. **Diff**: Rust computes (histogram; Myers above 20k lines — histogram is O(lines × changes)); frontend gets hunks + line text only for visible region when file is big (`big = true` → page lines on scroll).
5. **Thresholds**: `bigFile = 5 MB or 50k lines` → no highlight, context collapsed; `binary` → no diff.
6. **Cache**: LRU 64 MB for blobs, 200 entries for diffs, keyed by `(oldOid, newOid, opts)`.
7. **Frontend**: virtual lists, no re-render of whole list on status refresh (keyed reconcile by path), language packs lazy-loaded.

## Naming
- Rust: `snake_case` fns, `PascalCase` types; modules named by domain noun (`status`, `diff`).
- TS: `camelCase` fns/vars, `PascalCase` components; one component per file.
- Short + meaningful: `stat`, `hunk`, `sel`, `opts`, `oid`, `base/ours/theirs`, `old/new`.
