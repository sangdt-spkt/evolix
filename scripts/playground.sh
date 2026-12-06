#!/usr/bin/env bash
# Build a throwaway git playground for manual testing of Evolix (Phase 1–4).
#   scripts/playground.sh [dir]     # default: ../evolix-playground (next to the repo)
#   scripts/playground.sh --force   # rebuild (only deletes a dir this script made)
#
# Layout:
#   remote.git/   bare "origin" (push / fetch / pull target)
#   repo/         main test repo — open this one in Evolix
#   teammate/     second clone used to push commits you don't have yet
#   conflict/     clone left in the middle of a conflicted merge
set -euo pipefail

force=0
args=()
for a in "$@"; do [[ $a == --force ]] && force=1 || args+=("$a"); done
here="$(cd "$(dirname "$0")/.." && pwd)"
root="${args[0]:-$(dirname "$here")/evolix-playground}"
marker=.evolix-playground

if [[ -e $root ]]; then
  if [[ $force == 1 && -f $root/$marker ]]; then rm -rf "$root"
  else echo "error: $root exists (rerun with --force to rebuild it)" >&2; exit 1; fi
fi
mkdir -p "$root" && touch "$root/$marker"
root="$(cd "$root" && pwd)"

# Deterministic history: every commit is 3 h after the previous one.
tick=$(date -d 2026-10-01T09:00:00 +%s)
who_default="Evolix Tester <tester@example.com>"
commit() { # commit "msg" [author]
  local who="${2:-$who_default}"
  git add -A
  tick=$((tick + 10800))
  GIT_AUTHOR_DATE="@$tick +0700" GIT_COMMITTER_DATE="@$tick +0700" \
    git commit -q --author="$who" -m "$1"
}
setup_user() { git config user.name "Evolix Tester"; git config user.email tester@example.com; }

png() { # png path w h — small RGB gradient, real PNG for the image preview
  python3 - "$@" <<'PY'
import struct, sys, zlib
path, w, h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
raw = b"".join(b"\0" + bytes(v for x in range(w) for v in (x * 255 // w, y * 255 // h, 160)) for y in range(h))
def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                       + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
PY
}

git init -q --bare -b main "$root/remote.git"
git init -q -b main "$root/repo"
cd "$root/repo"
setup_user
git remote add origin "$root/remote.git"

# ── base history ─────────────────────────────────────────────────────────────
cat > README.md <<'EOF'
# Playground

Sample project used to test the Evolix git client.
EOF
cat > .gitignore <<'EOF'
node_modules/
build/
*.log
EOF
commit "Initial commit"

mkdir -p src/util docs
cat > src/app.ts <<'EOF'
import { add, mul } from "./util/math";

export function main(argv: string[]): number {
  const nums = argv.map(Number);
  const sum = nums.reduce(add, 0);
  const product = nums.reduce(mul, 1);
  console.log(`sum=${sum} product=${product}`);
  return 0;
}
EOF
cat > src/util/math.ts <<'EOF'
export const add = (a: number, b: number) => a + b;
export const mul = (a: number, b: number) => a * b;
EOF
echo '*.tmp' > src/.gitignore
commit "Add app entry and math helpers"

cat > docs/guide.md <<'EOF'
# Guide

## Install
Run the installer.

## Usage
Call `main` with numbers.
EOF
commit "Write a short guide" "Lan Nguyen <lan@example.com>"

git tag -a v0.1.0 -m "First release"

# Long file: 300 lines, edited in several places later (multi-hunk diffs).
seq 1 300 | sed 's/^/line /' > src/long.txt
commit "Add long text file"

# Binary + image, big file (> 50k lines → no highlight), one very long line.
mkdir -p assets data
png assets/logo.png 64 64
head -c 4096 /dev/urandom > assets/blob.bin
seq 1 60000 | awk '{ printf "row %06d,value %d,%s\n", $1, $1 * 7 % 1000, ($1 % 2 ? "odd" : "even") }' > data/big.csv
python3 -c 'print("const data=[" + ",".join(str(i) for i in range(20000)) + "];")' > assets/min.js
commit "Add assets, big csv and minified js"

# Awkward paths, CRLF, no final newline, executable bit.
mkdir -p "path with spaces" "tài liệu"
echo "spaces are fine" > "path with spaces/file name.txt"
echo "Ghi chú tiếng Việt" > "tài liệu/ghi chú.md"
printf 'windows line 1\r\nwindows line 2\r\n' > windows.txt
printf 'no newline at end' > no-eol.txt
printf '#!/bin/sh\necho build\n' > build.sh
commit "Add files with awkward names and line endings"
chmod +x build.sh
commit "Make build.sh executable"

# ── branches merged with --no-ff (graph lanes) ──────────────────────────────
git checkout -q -b feature/parser
cat > src/parser.ts <<'EOF'
export function parse(input: string): string[] {
  return input.split(/\s+/).filter(Boolean);
}
EOF
commit "Add parser" "Minh Tran <minh@example.com>"
echo 'export const isEmpty = (s: string) => s.trim() === "";' >> src/parser.ts
commit "Parser: add isEmpty" "Minh Tran <minh@example.com>"

git checkout -q main
sed -i 's/Run the installer./Run `npm install`./' docs/guide.md
commit "Guide: real install command"

git checkout -q -b feature/theme
echo "body { color: #333; }" > src/theme.css
commit "Add theme" "Lan Nguyen <lan@example.com>"

git checkout -q main
GIT_AUTHOR_DATE="@$((tick += 10800)) +0700" GIT_COMMITTER_DATE="@$tick +0700" \
  git merge -q --no-ff feature/parser -m "Merge branch 'feature/parser'"
git checkout -q feature/theme
echo "a { color: teal; }" >> src/theme.css
commit "Theme: links" "Lan Nguyen <lan@example.com>"
git checkout -q main
GIT_AUTHOR_DATE="@$((tick += 10800)) +0700" GIT_COMMITTER_DATE="@$tick +0700" \
  git merge -q --no-ff feature/theme -m "Merge branch 'feature/theme'"

# Rename + delete in history (rename detection in log / commit details).
git mv src/util/math.ts src/util/arith.ts
sed -i 's#./util/math#./util/arith#' src/app.ts
commit "Rename math.ts to arith.ts"
git rm -q -- no-eol.txt
commit "Remove no-eol.txt"
sed -i -e 's/^line 10$/line ten/' -e 's/^line 150$/line one-fifty/' -e 's/^line 290$/line two-ninety/' src/long.txt
commit "Edit long.txt in three places"
git tag v0.2.0   # lightweight tag

# Commit with a long, multi-paragraph message.
echo "0.2.0" > VERSION
git add VERSION
tick=$((tick + 10800))
GIT_AUTHOR_DATE="@$tick +0700" GIT_COMMITTER_DATE="@$tick +0700" git commit -q -F - <<'EOF'
Add VERSION file with a subject line that is intentionally longer than seventy-two characters

The body explains the change over several lines so the commit details
panel has something to wrap.

- bullet one
- bullet two

Signed-off-by: Evolix Tester <tester@example.com>
EOF

# More filler so the log needs scrolling.
for i in $(seq 1 25); do
  echo "change $i" >> CHANGELOG.md
  commit "Changelog entry $i" "$([[ $((i % 3)) == 0 ]] && echo "Minh Tran <minh@example.com>" || echo "$who_default")"
done

# ── remote: push, gone branch, unmerged branch ──────────────────────────────
git push -q -u origin main
git push -q origin --tags

git checkout -q -b feature/old main~5
echo "old idea" > old.txt; git add old.txt; commit "Old idea"
git push -q -u origin feature/old           # will become [gone]

git checkout -q -b feature/login main
cat > src/login.ts <<'EOF'
export function login(user: string, pass: string): boolean {
  return user.length > 0 && pass.length >= 8;
}
EOF
commit "Add login stub"
git push -q -u origin feature/login
echo "// TODO: rate limit" >> src/login.ts
commit "Login: todo note"                    # ahead 1 of origin/feature/login

git checkout -q -b local-only main~2         # never pushed
echo "scratch" > scratch.txt; git add scratch.txt; commit "Local-only scratch"

# ── teammate pushes work we don't have ──────────────────────────────────────
git clone -q "$root/remote.git" "$root/teammate"
(
  cd "$root/teammate"; setup_user
  echo "teammate change 1" >> CHANGELOG.md; git add -A; commit "Teammate: changelog" "Lan Nguyen <lan@example.com>"
  sed -i 's/Sample project/Small sample project/' README.md; git add -A; commit "Teammate: README wording" "Lan Nguyen <lan@example.com>"
  git push -q origin main
  git checkout -q -b feature/remote-only
  echo "only on remote" > remote.txt; git add -A; commit "Remote-only branch" "Lan Nguyen <lan@example.com>"
  git push -q -u origin feature/remote-only
  git push -q origin --delete feature/old
)

# Local main: 1 commit ahead, 2 behind after fetch.
git checkout -q main
echo "local unpushed change" >> CHANGELOG.md
commit "Local: unpushed changelog entry"
git fetch -q --prune origin

# ── working tree changes (Changes panel + diff) ─────────────────────────────
# Staged and unstaged in the same file.
sed -i 's/^line 20$/line twenty (staged)/' src/long.txt
git add src/long.txt
sed -i -e 's/^line 100$/line hundred (unstaged)/' -e 's/^line 200$/line two-hundred (unstaged)/' \
       -e '250a inserted after 250' -e '/^line 280$/d' src/long.txt
# Word-level + whitespace-only edits.
sed -i 's/const sum = nums.reduce(add, 0);/const total = nums.reduce(add, 0);/' src/app.ts
sed -i 's/^  return 0;/    return 0;/' src/app.ts
# Staged new file, staged rename, staged delete, unstaged delete.
echo "export const VERSION = '0.3.0';" > src/version.ts; git add src/version.ts
git mv docs/guide.md docs/GUIDE.md
git rm -q --cached -- windows.txt && rm windows.txt
rm "path with spaces/file name.txt"
# Binary + image modified.
png assets/logo.png 96 64
head -c 4096 /dev/urandom > assets/blob.bin
# Untracked (incl. nested dir) and ignored files.
mkdir -p notes/deep/er node_modules/pkg build
echo "todo" > notes/todo.md
echo "deep" > notes/deep/er/file.txt
echo "untracked ✓" > "tài liệu/mới.md"
echo "ignored" > node_modules/pkg/index.js
echo "ignored" > build/out.js
echo "ignored" > debug.log
echo "ignored by nested .gitignore" > src/cache.tmp
# Big untracked file (> 32 MB → "too large" state).
{ yes "this line is padding for a very large file used to test limits" || true; } | head -c 34000000 > data/too-large.txt

# ── conflict: clone left mid-merge ──────────────────────────────────────────
git clone -q "$root/remote.git" "$root/conflict"
(
  cd "$root/conflict"; setup_user
  git checkout -q -b topic
  sed -i 's/Small sample project/Topic sample project/' README.md
  printf 'export const add = (a: number, b: number) => a + b + 0;\n' > src/util/arith.ts
  echo "topic version" > both-added.txt
  git rm -q VERSION
  git add -A; commit "Topic changes" "Minh Tran <minh@example.com>"
  git checkout -q main
  sed -i 's/Small sample project/Main sample project/' README.md
  printf 'export const add = (x: number, y: number) => x + y;\n' > src/util/arith.ts
  echo "main version" > both-added.txt
  echo "0.2.1" > VERSION
  git add -A; commit "Main changes"
  git merge topic >/dev/null 2>&1 || true   # conflicts: content, add/add, modify/delete
)

cat <<EOF
Playground ready: $root
  repo/       open this in Evolix (main ahead 1 / behind 2, staged + unstaged + untracked changes)
  conflict/   mid-merge with content, add/add and modify/delete conflicts
  teammate/   push from here to make 'repo' fall behind
  remote.git  bare origin
Rebuild: scripts/playground.sh --force
EOF
