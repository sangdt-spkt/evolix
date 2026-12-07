import { Show } from 'solid-js';
import { ChangesPanel } from '../changes/ChangesPanel';
import { termStore } from '../../stores/term';
import { ui } from '../../stores/ui';
import { OpBanner } from '../merge/OpBanner';
import { BottomPanel } from './BottomPanel';
import { MainArea } from './MainArea';
import { Rail } from './Rail';
import { Sidebar } from './Sidebar';
import css from './shell.module.css';

/**
 * ┌ Merge / rebase banner? ────────┐
 * ├Rail┬Sidebar?┬Changes?┬Main─────┤  (Changes hidden in History)
 * ├────┴────────┴───────┴──────────┤
 * │ Terminal?                      │
 */
export function Workspace() {
  return (
    <div class={css.col}>
      <OpBanner />
      <div class={css.row}>
        <Rail />
        <Show when={ui.sidebar}>
          <Sidebar />
        </Show>
        <Show when={ui.view !== 'history'}>
          <ChangesPanel />
        </Show>
        <MainArea />
      </div>
      <Show when={ui.term || termStore.state.tabs.length > 0}>
        <BottomPanel />
      </Show>
    </div>
  );
}
