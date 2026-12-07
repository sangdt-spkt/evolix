import { createEffect, onCleanup, onMount, Show } from 'solid-js';
import { Palette } from './features/palette/Palette';
import { Settings } from './features/settings/Settings';
import './features/shell/commands';
import { useShortcuts } from './features/shell/keys';
import { StatusBar } from './features/shell/StatusBar';
import { TitleBar } from './features/shell/TitleBar';
import { Welcome } from './features/shell/Welcome';
import { Workspace } from './features/shell/Workspace';
import { inTauri } from './ipc/core';
import { repoStore } from './stores/repo';
import { startAskpass } from './stores/askpass';
import { startSync } from './stores/sync';
import { updateStore } from './stores/update';
import { codeLineH, ui } from './stores/ui';
import { DialogHost } from './ui/Dialog';
import { MenuHost } from './ui/Menu';
import { Toasts } from './ui/Toasts';
import css from './features/shell/shell.module.css';

export function App() {
  useShortcuts();

  createEffect(() => {
    document.documentElement.dataset.theme = ui.theme;
  });
  createEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--code-fs', `${ui.codeFs}px`);
    root.setProperty('--code-lh', `${codeLineH()}px`);
  });

  let stopSync: (() => void) | undefined;
  onCleanup(() => stopSync?.());

  onMount(async () => {
    if (!inTauri) {
      repoStore.setErr('Running outside Tauri: git commands are unavailable.');
      return;
    }
    startAskpass();
    void updateStore.start();
    stopSync = await startSync();
    await repoStore.loadRecent();
    // Reopen the last repository, like most editors do.
    const last = repoStore.recent()[0];
    if (last) await repoStore.open(last.root);
  });

  return (
    <div class={css.app}>
      <TitleBar />
      <Show when={repoStore.repo()} fallback={<Welcome />}>
        <Workspace />
      </Show>
      <StatusBar />
      <Palette />
      <Settings />
      <MenuHost />
      <DialogHost />
      <Toasts />
    </div>
  );
}
