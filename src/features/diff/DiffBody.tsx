import { createEffect, createSignal, Match, on, Show, Switch } from 'solid-js';
import type { FileDiff } from '../../ipc/types';
import { ui } from '../../stores/ui';
import shell from '../shell/shell.module.css';
import { highlightDiff, type Spans } from './highlight';
import type { Nav } from './nav';
import { SplitView } from './SplitView';
import { UnifiedView } from './UnifiedView';
import css from './diff.module.css';
import '../../styles/syntax.css';

/**
 * Diff content for any source (working tree or a commit): unified / split
 * rows, syntax highlight, and the binary / too-large / empty states.
 * `actions` = show hunk stage/unstage/discard (working tree only).
 */
export function DiffBody(props: { diff: FileDiff | null; loading: boolean; actions: boolean; nav: (n: Nav) => void }) {
  const [spans, setSpans] = createSignal<Spans | null>(null);

  // Syntax highlight after the diff arrives (skipped for big files).
  createEffect(
    on(
      () => props.diff,
      async (diff) => {
        setSpans(null);
        if (!diff || diff.big || !diff.hunks.length) return;
        const s = await highlightDiff(diff);
        if (props.diff === diff) setSpans(s);
      },
    ),
  );

  const d = () => props.diff;
  return (
    <div class={css.body}>
      <Switch>
        <Match when={!d() && props.loading}>
          <div class={shell.empty}>Loading…</div>
        </Match>
        <Match when={d()?.binary}>
          <div class={shell.empty}>
            <b>Binary file</b>No text diff.
          </div>
        </Match>
        <Match when={d()?.tooLarge}>
          <div class={shell.empty}>
            <b>File too large to diff</b>Over 32 MB.
          </div>
        </Match>
        <Match when={d() && !d()!.hunks.length}>
          <div class={shell.empty}>
            <b>No changes</b>
            {ui.diffWs ? 'Only whitespace differs.' : 'The file content is identical.'}
          </div>
        </Match>
        <Match when={d()}>
          {(x) => (
            <>
              <Show when={x().big}>
                <div class={css.note}>Large file: syntax highlighting is off.</div>
              </Show>
              <Show
                when={ui.diffMode === 'split'}
                fallback={<UnifiedView diff={x()} spans={spans()} actions={props.actions} nav={props.nav} />}
              >
                <SplitView diff={x()} spans={spans()} actions={props.actions} nav={props.nav} />
              </Show>
            </>
          )}
        </Match>
      </Switch>
    </div>
  );
}
