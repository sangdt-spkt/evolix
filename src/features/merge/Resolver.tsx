import { createEffect, createMemo, createSignal, Match, on, Show, Switch } from 'solid-js';
import { conflictLoad } from '../../ipc/op';
import type { Merge3 } from '../../ipc/types';
import { opStore } from '../../stores/op';
import { repoStore } from '../../stores/repo';
import { statusStore } from '../../stores/status';
import { toError } from '../../ipc/core';
import { Button } from '../../ui/Button';
import { PathLabel } from '../diff/PathLabel';
import diffCss from '../diff/diff.module.css';
import shell from '../shell/shell.module.css';
import { Panes } from './Panes';
import css from './merge.module.css';

/** 3-pane resolver for the conflicted file selected in the Changes panel. */
export function Resolver() {
  const path = () => statusStore.cur()?.change.path ?? null;
  const key = createMemo(() => {
    const id = repoStore.id();
    const p = path();
    return id !== undefined && p ? { id, path: p } : null;
  }, null, { equals: (a, b) => a?.id === b?.id && a?.path === b?.path });

  const [merge, setMerge] = createSignal<Merge3 | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  let seq = 0;
  createEffect(
    on(key, async (k) => {
      const my = ++seq;
      setMerge(null);
      setError(null);
      if (!k) return;
      try {
        const m = await conflictLoad(k.id, k.path);
        if (my === seq) setMerge(m);
      } catch (e) {
        if (my === seq) setError(toError(e).msg);
      }
    }),
  );

  return (
    <Switch fallback={<div class={shell.empty}>Loading…</div>}>
      <Match when={error()}>
        <div class={shell.empty}>
          <b>Cannot open the conflict</b>
          {error()}
        </div>
      </Match>
      <Match when={merge()} keyed>
        {(m) => (
          <Show when={m.ours != null && m.theirs != null && !m.binary && !m.big} fallback={<TakePanel m={m} />}>
            <Panes m={m} repoId={key()!.id} />
          </Show>
        )}
      </Match>
    </Switch>
  );
}

/** Files that can't be merged line by line: pick a whole side. */
function TakePanel(props: { m: Merge3 }) {
  const m = () => props.m;
  const op = opStore.op;
  const reason = () => {
    if (m().big) return 'Too large to merge line by line (over 8 MB per side).';
    if (m().binary) return 'Binary file: it cannot be merged line by line.';
    if (m().ours == null) return `Deleted in ours (${op()?.ours ?? 'HEAD'}), changed in theirs (${op()?.theirs ?? 'incoming'}).`;
    return `Changed in ours (${op()?.ours ?? 'HEAD'}), deleted in theirs (${op()?.theirs ?? 'incoming'}).`;
  };
  const take = (side: 'ours' | 'theirs') => void opStore.take([m().path], side);
  const deleted = (side: 'ours' | 'theirs') => !m().binary && !m().big && m()[side] == null;

  return (
    <>
      <div class={diffCss.head}>
        <PathLabel path={m().path} />
        <span class={css.left}>Conflict</span>
      </div>
      <div class={shell.empty}>
        <b>{reason()}</b>
        Pick the version to keep. The file is marked resolved right away.
        <div class={css.takeBtns}>
          <Button class={css.btnOurs} onClick={() => take('ours')}>
            {deleted('ours') ? 'Delete file (ours)' : 'Keep ours'}
          </Button>
          <Button class={css.btnTheirs} onClick={() => take('theirs')}>
            {deleted('theirs') ? 'Delete file (theirs)' : 'Keep theirs'}
          </Button>
        </div>
      </div>
    </>
  );
}
