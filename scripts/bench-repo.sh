#!/usr/bin/env bash
# Build a large synthetic repo to benchmark Evolix (Phase 7b). Lives under
# $HOME so the dev container can see it. Takes ~1-2 min, ~1 GB on disk.
#
#   scripts/bench-repo.sh [dir] [files] [commits]
#     defaults: ~/evolix-test/big  100000  30000
#
# Shape (roughly a Linux-kernel-sized worktree):
#   d000..d099/s00..s49/f00..f19.c   tracked files (files / 1000 per subdir)
#   big/data.txt                     200k-line file, 2k lines edited -> big diff
#   node_modules/                    20k ignored dirs (watcher stress)
#   d001/.gitignore                  nested ignore (*.tmp)
#   history: `commits` commits, a merge from a side branch every 50
#   worktree: 300 modified files, 1000 untracked files
set -euo pipefail

dir="${1:-$HOME/evolix-test/big}"
files="${2:-100000}"
commits="${3:-30000}"

rm -rf "$dir"
mkdir -p "$dir"
cd "$dir"
git init -q -b main
git config user.name Bench
git config user.email bench@example.com

python3 - "$files" "$commits" <<'PY' | git fast-import --quiet
import sys
files, commits = int(sys.argv[1]), int(sys.argv[2])
out = sys.stdout.buffer
w = out.write

def path(i):
    return f"d{i // 1000:03d}/s{i // 20 % 50:02d}/f{i % 20:02d}.c"

def blob(text):
    b = text.encode()
    w(b"data %d\n" % len(b)); w(b); w(b"\n")

def body(i, rev):
    return "".join(f"int f{i}_{n}(void) {{ return {n * rev}; }}\n" for n in range(12))

t = 1_600_000_000
mark = 0
def commit(ref, msg, changes, parents=(), merge=None):
    global t, mark
    mark += 1; t += 60
    w(f"commit {ref}\nmark :{mark}\n".encode())
    w(f"author Bench <bench@example.com> {t} +0000\n".encode())
    w(f"committer Bench <bench@example.com> {t} +0000\n".encode())
    blob(msg)
    for p in parents: w(f"from :{p}\n".encode())
    if merge: w(f"merge :{merge}\n".encode())
    for p, text in changes:
        w(f"M 100644 inline {p}\n".encode()); blob(text)
    return mark

# Root commit: every file, the big file, ignore rules.
init = [(path(i), body(i, 0)) for i in range(files)]
init.append(("big/data.txt", "".join(f"line {n} value {n * 7}\n" for n in range(200_000))))
init.append((".gitignore", "node_modules/\n*.log\n"))
init.append(("d001/.gitignore", "*.tmp\n"))
head = commit("refs/heads/main", "initial import", init)

side = head
for c in range(1, commits):
    i = (c * 7919) % files
    if c % 50 == 0:
        side = commit("refs/heads/side", f"side work {c}", [(path((i + 3) % files), body(i, c))], (side,))
        head = commit("refs/heads/main", f"Merge side {c}", [], (head,), side)
    else:
        head = commit("refs/heads/main", f"change {c}: tweak f{i}", [(path(i), body(i, c))], (head,))
w(b"done\n")
PY

git checkout -q -f main
git tag v1 HEAD~500

# Worktree state.
python3 - "$files" <<'PY'
import os, sys
files = int(sys.argv[1])
for k in range(300):
    i = (k * 331) % files
    p = f"d{i // 1000:03d}/s{i // 20 % 50:02d}/f{i % 20:02d}.c"
    with open(p, "a") as f: f.write("// edited\n")
os.makedirs("new", exist_ok=True)
for k in range(1000):
    with open(f"new/u{k:04d}.txt", "w") as f: f.write("untracked\n")
lines = open("big/data.txt").read().split("\n")
for n in range(0, 200_000, 100): lines[n] = f"line {n} CHANGED"
open("big/data.txt", "w").write("\n".join(lines))
for a in range(200):
    for b in range(100):
        os.makedirs(f"node_modules/p{a:03d}/m{b:03d}", exist_ok=True)
open("d001/x.tmp", "w").write("ignored\n")
PY

echo "Bench repo ready: $dir ($(git rev-list --count HEAD) commits, $(git ls-files | wc -l) files)"
