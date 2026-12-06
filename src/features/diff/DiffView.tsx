import { Show } from 'solid-js';
import { diffStore } from '../../stores/diff';
import { statusStore } from '../../stores/status';
import { Button } from '../../ui/Button';
import { toggleStage } from '../changes/actions';
import shell from '../shell/shell.module.css';
import { DiffBody } from './DiffBody';
import { DiffTools } from './DiffTools';
import { PathLabel } from './PathLabel';
import type { Nav } from './nav';
import css from './diff.module.css';

const AREA_LABEL = { staged: 'Staged', unstaged: 'Unstaged', untracked: 'Untracked', conflict: 'Conflict' };

/** Diff of the change selected in the Changes panel. */
export function DiffView() {
  const d = diffStore.diff;
  let nav: Nav | undefined;

  return (
    <Show
      when={statusStore.cur()}
      fallback={
        <div class={shell.empty}>
          <b>Select a file to see its diff</b>
        </div>
      }
    >
      {(c) => (
        <>
          <div class={css.head}>
            <PathLabel path={c().change.path} orig={c().change.orig} />
            <span class={css.badge}>{AREA_LABEL[c().area]}</span>
            <Show when={d()}>
              {(x) => (
                <>
                  <span class={css.plus}>+{x().added}</span>
                  <span class={css.minus}>−{x().removed}</span>
                </>
              )}
            </Show>
            <span class={shell.spacer} />
            <DiffTools nav={() => nav} />
            <Show when={c().area !== 'conflict'}>
              <Button onClick={() => toggleStage([c()])} disabled={statusStore.busy()}>
                {c().area === 'staged' ? 'Unstage file' : 'Stage file'}
              </Button>
            </Show>
          </div>
          <DiffBody diff={d()} loading={diffStore.loading()} actions nav={(n) => (nav = n)} />
        </>
      )}
    </Show>
  );
}
