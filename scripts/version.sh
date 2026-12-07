#!/usr/bin/env bash
# Set the app version everywhere it is written, then print the release steps.
#   scripts/version.sh 0.2.0
set -euo pipefail

v="${1:?usage: scripts/version.sh X.Y.Z}"
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]] || { echo "not a semver: $v" >&2; exit 1; }
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

node - "$v" <<'JS'
const fs = require('fs');
const v = process.argv[2];
for (const f of ['package.json', 'src-tauri/tauri.conf.json']) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  j.version = v;
  fs.writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
}
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
lock.version = v;
if (lock.packages?.['']) lock.packages[''].version = v;
fs.writeFileSync('package-lock.json', JSON.stringify(lock, null, 2) + '\n');
JS

# First `version = "…"` in Cargo.toml is the package's.
sed -i.bak "0,/^version = \".*\"/s//version = \"$v\"/" src-tauri/Cargo.toml && rm src-tauri/Cargo.toml.bak
cargo update -p evolix --offline --manifest-path src-tauri/Cargo.toml >/dev/null 2>&1 \
  || echo "note: Cargo.lock updates on the next build"

echo "Version set to $v. Next:"
echo "  git commit -am \"Release v$v\" && git tag v$v && git push && git push origin v$v"
echo "  then publish the draft release on GitHub when CI is green."
