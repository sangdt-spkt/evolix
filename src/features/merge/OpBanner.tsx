import { Match, Show, Switch } from 'solid-js';
import type { OpState } from '../../ipc/types';
import { opStore, VERB } from '../../stores/op';
import { Button } from '../../ui/Button';
import { confirm } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import shell from '../shell/shell.module.css';
import css from './merge.module.css';

/** State of a merge / rebase / cherry-pick / revert in progress, with its actions. */
export function OpBanner() {
  return (
    <Show when={opStore.op()}>
      {(o) => {
        const n = () => opStore.conflicts().length;
        return (
          <div class={css.banner} role="status">
            <span class={css.icon}>
              <Icon name="merge" size={16} />
            </span>
            <span class={css.what}>
              <What o={o()} />
            </span>
            <Show when={o().step != null && o().total != null}>
              <span class={css.step}>
                step {o().step}/{o().total}
              </span>
            </Show>
            <span class={n() ? css.left : css.ok}>
              {n() ? `${n()} conflict${n() > 1 ? 's' : ''} left` : 'No conflicts left'}
            </span>
            <span class={shell.spacer} />
            <Button kind="ghost" disabled={opStore.busy()} onClick={() => void abort(o())}>
              Abort
            </Button>
            <Show when={o().kind !== 'merge'}>
              <Button disabled={opStore.busy()} onClick={() => void skip(o())}>
                Skip
              </Button>
            </Show>
            <Button
              kind="primary"
              disabled={n() > 0 || opStore.busy()}
              title={
                n() > 0
                  ? 'Resolve every conflict first'
                  : o().kind === 'rebase'
                    ? 'Commit and apply the next commits'
                    : 'Commit with the message in the commit box'
              }
              onClick={() => void opStore.act('continue')}
            >
              Continue
            </Button>
          </div>
        );
      }}
    </Show>
  );
}

function What(props: { o: OpState }) {
  return (
    <Switch>
      <Match when={props.o.kind === 'merge'}>
        Merging <b>{props.o.theirs}</b> into <b>{props.o.ours}</b>
      </Match>
      <Match when={props.o.kind === 'rebase'}>
        Rebasing onto <b>{props.o.ours}</b>
        <Show when={props.o.theirs}>
          {' '}· applying <b>{props.o.theirs}</b>
        </Show>
      </Match>
      <Match when={props.o.kind === 'cherryPick'}>
        Cherry-picking <b>{props.o.theirs}</b> onto <b>{props.o.ours}</b>
      </Match>
      <Match when={props.o.kind === 'revert'}>
        Reverting <b>{props.o.theirs}</b> on <b>{props.o.ours}</b>
      </Match>
    </Switch>
  );
}

async function abort(o: OpState) {
  const ok = await confirm({
    title: `Abort the ${VERB[o.kind].toLowerCase()}?`,
    msg: 'Everything goes back to how it was before it started. Conflict resolutions made so far are lost.',
    ok: 'Abort',
    danger: true,
  });
  if (ok) await opStore.act('abort');
}

async function skip(o: OpState) {
  const ok = await confirm({
    title: `Skip ${o.theirs || 'this commit'}?`,
    msg: "This commit's changes are dropped.",
    ok: 'Skip',
    danger: true,
  });
  if (ok) await opStore.act('skip');
}
