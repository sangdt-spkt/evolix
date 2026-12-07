#!/usr/bin/env bash
# Run a command inside the Evolix dev container (default: `npm run tauri dev`).
#   scripts/dev.sh                 # run the app, window shows on host X11
#   scripts/dev.sh build           # (re)build the dev image
#   scripts/dev.sh shell           # interactive shell in the container
#   scripts/dev.sh <cmd...>        # any command, e.g. scripts/dev.sh npm run check
set -euo pipefail

img=evolix-dev
root="$(cd "$(dirname "$0")/.." && pwd)"

if [[ "${1:-}" == "build" ]]; then
  exec docker build -t "$img" \
    --build-arg UID="$(id -u)" --build-arg GID="$(id -g)" \
    -f "$root/docker/dev.Dockerfile" "$root/docker"
fi

docker image inspect "$img" >/dev/null 2>&1 || "$0" build

# Allow local containers to draw on the host display.
command -v xhost >/dev/null && { xhost +local: >/dev/null || true; }

if [[ "${1:-}" == "shell" ]]; then set -- bash; fi
if [[ $# -eq 0 ]]; then set -- bash -lc "npm install && npm run tauri dev"; fi

# dbus-run-session: a session bus inside the container. Without one, GTK /
# WebKit wait on D-Bus timeouts and the window takes ~6 s instead of < 1 s.
# $HOME is mounted at the same path so repos opened in the app resolve to
# real host paths. Cargo registry + target live in volumes (faster, no clutter).
tty=-i; [[ -t 0 && -t 1 ]] && tty=-it
exec docker run --rm $tty \
  --name evolix-dev-$$ \
  --network host \
  --ipc host \
  -e DISPLAY="${DISPLAY:-:0}" \
  -e HOME="$HOME" \
  -e CARGO_TARGET_DIR=/cache/target \
  -e WEBKIT_DISABLE_DMABUF_RENDERER=1 \
  -v /tmp/.X11-unix:/tmp/.X11-unix \
  -v "$HOME:$HOME" \
  -v evolix-cargo-registry:/opt/cargo/registry \
  -v evolix-target:/cache/target \
  --device /dev/dri \
  -w "$root" \
  "$img" dbus-run-session -- "$@"
