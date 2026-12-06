import { Show } from 'solid-js';
import { logStore } from '../../stores/log';
import { resize, ui } from '../../stores/ui';
import { Resizer } from '../../ui/Resizer';
import { DiffBody } from '../diff/DiffBody';
import { DiffTools } from '../diff/DiffTools';
import type { Nav } from '../diff/nav';
import { PathLabel } from '../diff/PathLabel';
import diffCss from '../diff/diff.module.css';
import shell from '../shell/shell.module.css';
import { CommitDetail } from './CommitDetail';
import { LogList } from './LogList';
import css from './history.module.css';

/**
 * ┌ Commit list + graph ─────────────────┐
 * ├ Details + files ┬ Diff of the file ──┤
 */
export function HistoryView() {
  let nav: Nav | undefined;
  return (
    <div class={shell.col}>
      <LogList />
      <Resizer axis="y" label="Resize commit list" size={ui.logH} onSize={(px) => resize('logH', px)} />
      <div class={shell.row}>
        <CommitDetail />
        <Resizer axis="x" label="Resize commit details" size={ui.detailW} onSize={(px) => resize('detailW', px)} />
        <div class={`${shell.col} ${css.diff}`}>
          <Show
            when={logStore.file()}
            fallback={<div class={shell.empty}>{logStore.info() ? <b>Select a file to see its changes</b> : null}</div>}
          >
            {(f) => (
              <>
                <div class={diffCss.head}>
                  <PathLabel path={f().path} orig={f().oldPath} />
                  <Show when={logStore.diff()}>
                    {(d) => (
                      <>
                        <span class={diffCss.plus}>+{d().added}</span>
                        <span class={diffCss.minus}>−{d().removed}</span>
                      </>
                    )}
                  </Show>
                  <span class={shell.spacer} />
                  <DiffTools nav={() => nav} />
                </div>
                <DiffBody diff={logStore.diff()} loading={logStore.diffLoading()} actions={false} nav={(n) => (nav = n)} />
              </>
            )}
          </Show>
        </div>
      </div>
    </div>
  );
}
