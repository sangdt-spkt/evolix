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
    repo.rs  stat.rs  diff.rs  branch.rs  tree.rs  log.rs
  git/
    cli.rs           run `git` (env, cwd, timeout, cancel, -z parsing helpers)
    repo.rs          open/discover repo, gix handle
    branch.rs        list/checkout/create/delete
    tree.rs          list one worktree directory (`ignore` crate, honors .gitignore), read file, path safety
    blob.rs          read a side: HEAD:path / :N:path (`git cat-file`) or worktree file
    status.rs        porcelain v2 parser → Status { staged, unstaged, untracked, conflicts, branch, ahead/behind }
    stage.rs         stage/unstage/discard via `--pathspec-from-file` on stdin (hunks: P3)
    log.rs           (P4) log pages + graph lanes
    remote.rs        (P4) fetch/pull/push with progress
    state.rs         (P5) merge/rebase/cherry-pick detection
    conflict.rs      (P5) read stages :1:/:2:/:3:, write result
  diff/
    mod.rs           sides per area, file_diff, apply_hunk
    engine.rs        imara-diff → raw hunks (token ranges) → rendered hunks + word ranges
    patch.rs         one-hunk patch for `git apply`
  watch.rs           notify watcher per repo, 150 ms debounce, .gitignore-aware, emits `repo://changed { repoId, kinds }`
  pty/mod.rs         (P6) spawn/resize/write/read
  cache/mod.rs       LRU (blob, diff) keyed by oid pair
  cmd/
    mod.rs  repo.rs  branch.rs  tree.rs  status.rs  diff.rs  ...

  recent.rs          recent repos list (app config dir, atomic write)

src/
  main.tsx  App.tsx
  ipc/               core.ts (typed `call`, AppError) + one wrapper file per domain + types.ts
  stores/            repo.ts  ui.ts  persist.ts  (P2+: status.ts  diff.ts)
  features/
    shell/           TitleBar, Sidebar, StatusBar, layout
    branches/        BranchList
    tree/            FileTree (lazy), FileView
    changes/         ChangesPanel, FileRow, groups
    diff/            DiffView (header), UnifiedView, SplitView, HunkHeader, Code, rows.ts, highlight.ts, nav.ts
    merge/           (P5) MergeBanner, Resolver3
    log/             (P4) LogView, Graph
    commit/          (P4) CommitBox
    terminal/        (P6) Terminal
  ui/                Button, IconButton, Resizer, Icon, Menu (context menu host), Dialog (prompt/confirm host), Toasts
  editor/            theme.ts (CSS-var colors), lang.ts (lazy language-data), Viewer.tsx (read-only)
  styles/            tokens.css, base.css
```

## IPC contract (Phase 0–3)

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
| `status_load` | `repoId` | `Status` (whole; streaming deferred until benchmarks show a need) |
| `stage` / `unstage` | `repoId, paths[]` | `()` |
| `discard` | `repoId, area, paths[]` | `()` — `untracked` deletes files (`git clean`), else `git restore --worktree` |
| `diff_file` | `repoId, area, path, orig?, opts { ctx, ignoreWs }` | `FileDiff { hunks[{ oldStart, oldLen, newStart, newLen, lines[{ kind, old, new, text, words, noEol }] }], added, removed, binary, tooLarge, big, ms }` |
| `diff_hunk` | `repoId, area, path, orig?, opts, hunk, action: stage\|unstage\|discard` | `()` — recomputes the diff, builds a one-hunk patch, `git apply --recount [--cached] [-R]` |

Events: `repo://changed { repoId, kinds: (worktree|index|head|refs|op)[] }` from the watcher, routed by `src/stores/sync.ts`: status on worktree/index/head/op, HEAD + branches on head/refs, file tree on worktree (sidebar open).

## Performance rules
1. **Status**: `git status --porcelain=v2 -z --untracked-files=all` (honors fsmonitor/untracked cache). Parsed in Rust, streamed in chunks of 500.
2. **Cancel**: job registry keyed by `(repoId, kind, key)`; new job kills the old child process.
3. **Tree**: one directory per call; worktree listing respects `.gitignore` via `ignore` crate.
4. **Diff**: Rust computes; frontend gets hunks + line text only for visible region when file is big (`big = true` → page lines on scroll).
5. **Thresholds**: `bigFile = 5 MB or 50k lines` → no highlight, context collapsed; `binary` → no diff.
6. **Cache**: LRU 64 MB for blobs, 200 entries for diffs, keyed by `(oldOid, newOid, opts)`.
7. **Frontend**: virtual lists, no re-render of whole list on status refresh (keyed reconcile by path), language packs lazy-loaded.

## Naming
- Rust: `snake_case` fns, `PascalCase` types; modules named by domain noun (`status`, `diff`).
- TS: `camelCase` fns/vars, `PascalCase` components; one component per file.
- Short + meaningful: `stat`, `hunk`, `sel`, `opts`, `oid`, `base/ours/theirs`, `old/new`.
