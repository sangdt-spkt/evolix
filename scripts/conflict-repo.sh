#!/usr/bin/env bash
# Build a throwaway repo whose branches conflict, to try merge / rebase /
# cherry-pick in the app. It must live under $HOME: the dev container mounts
# only $HOME, so a repo in /tmp is invisible to the app.
#
#   scripts/conflict-repo.sh [dir]     (default: ~/evolix-test/mtest)
#
# main and feat both change:
#   f        same lines on both sides -> line conflicts, plus clean changes
#   g        appended line            -> one conflict
#   bin.dat  binary, added on both    -> Keep ours / Keep theirs panel
#   gone     deleted on main, edited on feat -> modify/delete
set -euo pipefail

dir="${1:-$HOME/evolix-test/mtest}"
rm -rf "$dir"
mkdir -p "$dir"
cd "$dir"

git init -q -b main
git config user.name tester
git config user.email tester@example.com

printf 'a\nb\nc\nd\n' >f
printf 'one\n' >g
printf 'keep me\n' >gone
git add . && git commit -qm base

git checkout -qb feat
printf 'a\nTHEIRS\nc\nD2\n' >f
printf 'one\ntwo-feat\n' >g
printf 'keep me\nedited on feat\n' >gone
git commit -qam "feat: edit f, g, gone"
printf 'img-theirs\0' >bin.dat
git add bin.dat && git commit -qm "feat: add bin.dat"

git checkout -q main
printf 'A0\na\nOURS\nc\nd\n' >f
printf 'one\ntwo-main\n' >g
git rm -q gone
git commit -qam "main: edit f, g; delete gone"
printf 'img-ours\0' >bin.dat
git add bin.dat && git commit -qm "main: add bin.dat"

git log --oneline --graph --all
echo
echo "Repo ready: $dir"
echo "Open it in Evolix, right-click branch 'feat' -> Merge into main…"
