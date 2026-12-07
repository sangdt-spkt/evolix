# Releasing Evolix

Installers are built by `.github/workflows/release.yml` when a tag `vX.Y.Z` is
pushed. The tag must equal the version in `src-tauri/tauri.conf.json`.

| OS | Artifacts | Updater uses |
|---|---|---|
| Linux (built on Ubuntu 22.04) | `.AppImage`, `.deb`, `.rpm` | AppImage |
| macOS (universal: Apple Silicon + Intel) | `.dmg`, `.app.tar.gz` | `.app.tar.gz` |
| Windows | `.msi`, `-setup.exe` (NSIS) | either installer |

## One-time setup
1. **Updater key.** Generate it on your machine (it asks for a password; keep
   the key file safe — losing it means existing installs can no longer verify
   updates):
   ```
   npx tauri signer generate -w ~/.tauri/evolix.key
   ```
   - Put the content of `~/.tauri/evolix.key.pub` into
     `src-tauri/tauri.conf.json` → `plugins.updater.pubkey`.
   - GitHub → repo → Settings → Secrets and variables → Actions:
     `TAURI_SIGNING_PRIVATE_KEY` = content of `~/.tauri/evolix.key`,
     `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` = its password.
2. **Public repo.** The app downloads
   `https://github.com/sangdt-spkt/evolix/releases/latest/download/latest.json`
   without a token, so releases must be public.

## Each release
1. `scripts/version.sh 0.2.0` — sets the version in `package.json`,
   `package-lock.json`, `tauri.conf.json`, `Cargo.toml`.
2. Commit, `git tag v0.2.0`, push the commit and the tag.
3. CI builds a **draft** release. Check it, edit the notes (they are shown in
   the app's update dialog), then **Publish**. Installed apps see the update at
   their next start (Settings → Updates, or "Check for updates" in the palette).

## Code signing (not set up)
Builds are unsigned:
- **macOS**: Gatekeeper blocks the first launch. Right-click the app → Open, or
  `xattr -dr com.apple.quarantine /Applications/Evolix.app`.
- **Windows**: SmartScreen shows "Unknown publisher" → More info → Run anyway.

To sign later: an Apple Developer ID (secrets `APPLE_CERTIFICATE`,
`APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`,
`APPLE_PASSWORD`, `APPLE_TEAM_ID` — tauri-action picks them up) and a Windows
code-signing certificate (`bundle.windows` in `tauri.conf.json`).

## Local build
`npm run tauri build` (Linux: inside the dev container, `scripts/dev.sh npm run tauri build`).
Local builds skip updater artifacts, so they need no key.
