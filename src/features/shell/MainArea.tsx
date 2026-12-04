import { lazy, Match, Switch } from 'solid-js';
import { ui } from '../../stores/ui';
import css from './shell.module.css';

// CodeMirror is ~400 KB: load it on first file open, not at startup.
const FileView = lazy(() => import('../tree/FileView').then((m) => ({ default: m.FileView })));
const DiffView = lazy(() => import('../diff/DiffView').then((m) => ({ default: m.DiffView })));

/** Main content: diff / file view / resolver / history, by current view. */
export function MainArea() {
  return (
    <main class={css.col}>
      <Switch>
        <Match when={ui.view === 'changes'}>
          <DiffView />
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
