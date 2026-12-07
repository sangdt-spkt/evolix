import { getVersion } from '@tauri-apps/api/app';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { createRoot, createSignal } from 'solid-js';
import { inTauri } from '../ipc/core';
import { confirm } from '../ui/Dialog';
import { notify, notifyError } from './toast';
import { ui } from './ui';

type Phase = 'idle' | 'checking' | 'downloading';

/** App version and updates from GitHub Releases (release builds only). */
export const updateStore = createRoot(() => {
  const [version, setVersion] = createSignal('');
  const [phase, setPhase] = createSignal<Phase>('idle');
  const [pct, setPct] = createSignal<number | null>(null);

  const enabled = inTauri && !import.meta.env.DEV;

  async function install(u: Update) {
    setPhase('downloading');
    notify(`Downloading Evolix ${u.version}… The app restarts when it is installed.`);
    let total = 0;
    let got = 0;
    await u.downloadAndInstall((ev) => {
      if (ev.event === 'Started') total = ev.data.contentLength ?? 0;
      else if (ev.event === 'Progress') {
        got += ev.data.chunkLength;
        setPct(total ? Math.round((got / total) * 100) : null);
      }
    });
    await relaunch();
  }

  /** `manual`: report "up to date" and errors; the startup check stays quiet. */
  async function checkNow(manual: boolean) {
    if (!enabled) {
      if (manual) notify('Updates are checked in release builds only.');
      return;
    }
    if (phase() !== 'idle') return;
    setPhase('checking');
    try {
      const u = await check();
      if (!u) {
        if (manual) notify(`Evolix ${version()} is up to date.`);
        return;
      }
      const notes = (u.body ?? '').trim().slice(0, 600);
      const ok = await confirm({
        title: `Evolix ${u.version} is available`,
        msg: `You have ${u.currentVersion}.${notes ? `\n\n${notes}` : ''}`,
        ok: 'Install and restart',
      });
      if (ok) await install(u);
    } catch (e) {
      if (manual) notifyError(e);
      else console.warn('update check failed', e);
    } finally {
      setPhase('idle');
      setPct(null);
    }
  }

  /** Call once at startup. */
  async function start() {
    if (!inTauri) return;
    setVersion(await getVersion());
    if (enabled && ui.autoUpdate) setTimeout(() => void checkNow(false), 5000);
  }

  return { version, phase, pct, checkNow, start };
});
