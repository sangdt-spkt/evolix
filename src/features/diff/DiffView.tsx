import { createEffect, createSignal, Match, on, onCleanup, onMount, Show, Switch } from 'solid-js';
import { diffStore } from '../../stores/diff';
import { statusStore } from '../../stores/status';
import { setUi, ui } from '../../stores/ui';
import { Button } from '../../ui/Button';
import { toggleStage } from '../changes/actions';
import shell from '../shell/shell.module.css';
import { highlightDiff, type Spans } from './highlight';
import { jump, type Nav } from './nav';
import { SplitView } from './SplitView';
import { UnifiedView } from './UnifiedView';
import css from './diff.module.css';
import '../../styles/syntax.css';

const AREA_LABEL = { staged: 'Staged', unstaged: 'Unstaged', untracked: 'Untracked', conflict: 'Conflict' };

/** Diff of the selected change: header (modes, options, hunk nav) + body. */
export function DiffView() {
  const d = diffStore.diff;
  const [spans, setSpans] = createSignal<Spans | null>(null);
  let nav: Nav | undefined;

  // Syntax highlight after the diff arrives (skipped for big files).
  createEffect(
    on(d, async (diff) => {
      setSpans(null);
      if (!diff || diff.big || !diff.hunks.length) return;
      const s = await highlightDiff(diff);
      if (d() === diff) setSpans(s);
    }),
  );

  // Alt+↑ / Alt+↓: previous / next hunk.
  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      jump(nav, e.key === 'ArrowDown' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    onCleanup(() => window.removeEventListener('keydown', onKey));
  });

  const cur = statusStore.cur;
  const dir = () => {
    const p = cur()?.change.path ?? '';
    return p.slice(0, p.lastIndexOf('/') + 1);
  };
  const base = () => {
    const p = cur()?.change.path ?? '';
    return p.slice(p.lastIndexOf('/') + 1);
  };

  return (
    <Show
      when={cur()}
      fallback={
        <div class={shell.empty}>
          <b>Select a file to see its diff</b>
        </div>
      }
    >
      {(c) => (
        <>
          <div class={css.head}>
            <span class={css.path} title={c().change.path}>
              <Show when={c().change.orig}>
                <span class={css.dir}>{c().change.orig} → </span>
              </Show>
              <span class={css.dir}>{dir()}</span>
              {base()}
            </span>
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

            <div class={css.seg} role="group" aria-label="Diff layout">
              <button aria-pressed={ui.diffMode === 'unified'} onClick={() => setUi('diffMode', 'unified')}>
                Unified
              </button>
              <button aria-pressed={ui.diffMode === 'split'} onClick={() => setUi('diffMode', 'split')}>
                Split
              </button>
            </div>
            <button class={css.toggle} aria-pressed={ui.diffWs} title="Ignore whitespace" onClick={() => setUi('diffWs', (v) => !v)}>
              Whitespace
            </button>
            <button class={css.toggle} aria-pressed={ui.diffFull} title="Show the whole file" onClick={() => setUi('diffFull', (v) => !v)}>
              Full file
            </button>
            <button class={css.nav} aria-label="Previous hunk" title="Previous hunk (Alt+↑)" onClick={() => jump(nav, -1)}>
              ↑
            </button>
            <button class={css.nav} aria-label="Next hunk" title="Next hunk (Alt+↓)" onClick={() => jump(nav, 1)}>
              ↓
            </button>
            <Show when={c().area !== 'conflict'}>
              <Button onClick={() => toggleStage([c()])} disabled={statusStore.busy()}>
                {c().area === 'staged' ? 'Unstage file' : 'Stage file'}
              </Button>
            </Show>
          </div>

          <div class={css.body}>
            <Switch>
              <Match when={!d() && diffStore.loading()}>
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
                      fallback={<UnifiedView diff={x()} spans={spans()} nav={(n) => (nav = n)} />}
                    >
                      <SplitView diff={x()} spans={spans()} nav={(n) => (nav = n)} />
                    </Show>
                  </>
                )}
              </Match>
            </Switch>
          </div>
        </>
      )}
    </Show>
  );
}
