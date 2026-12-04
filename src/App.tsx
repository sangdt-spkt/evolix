import { createEffect, onCleanup, onMount, Show } from 'solid-js';
import { useShortcuts } from './features/shell/keys';
import { StatusBar } from './features/shell/StatusBar';
import { TitleBar } from './features/shell/TitleBar';
import { Welcome } from './features/shell/Welcome';
import { Workspace } from './features/shell/Workspace';
import { inTauri } from './ipc/core';
import { repoStore } from './stores/repo';
import { startSync } from './stores/sync';
import { ui } from './stores/ui';
import { DialogHost } from './ui/Dialog';
import { MenuHost } from './ui/Menu';
import { Toasts } from './ui/Toasts';
import css from './features/shell/shell.module.css';

export function App() {
  useShortcuts();

  createEffect(() => {
    document.documentElement.dataset.theme = ui.theme;
  });

  let stopSync: (() => void) | undefined;
  onCleanup(() => stopSync?.());

  onMount(async () => {
    if (!inTauri) {
      repoStore.setErr('Running outside Tauri: git commands are unavailable.');
      return;
    }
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
      <MenuHost />
      <DialogHost />
      <Toasts />
    </div>
  );
}
