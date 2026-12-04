import { lazy, Match, Show, Switch } from 'solid-js';
import { statusStore } from '../../stores/status';
import { ui } from '../../stores/ui';
import css from './shell.module.css';

// CodeMirror is ~400 KB: load it on first file open, not at startup.
const FileView = lazy(() => import('../tree/FileView').then((m) => ({ default: m.FileView })));

/** Main content: diff / file view / resolver / history, by current view. */
export function MainArea() {
  return (
    <main class={css.col}>
      <Switch>
        <Match when={ui.view === 'changes'}>
          <div class={css.empty}>
            <Show when={statusStore.cur()} fallback={<b>Select a file to see its diff</b>}>
              {(c) => <b class="mono">{c().change.path}</b>}
            </Show>
            Unified and split diff arrive in Phase 3.
          </div>
        </Match>
        <Match when={ui.view === 'file'}>
          <FileView />
        </Match>
        <Match when={ui.view === 'history'}>
          <div class={css.empty}>
            <b>History</b>
            Commit graph and details arrive in Phase 4.
          </div>
        </Match>
      </Switch>
    </main>
  );
}
