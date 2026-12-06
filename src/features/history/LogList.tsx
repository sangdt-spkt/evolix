import { createVirtualizer } from '@tanstack/solid-virtual';
import { createEffect, createMemo, For, Show } from 'solid-js';
import type { Commit } from '../../ipc/types';
import { logStore } from '../../stores/log';
import { setUi, ui } from '../../stores/ui';
import { IconButton } from '../../ui/Button';
import { ago, when } from '../../ui/format';
import { openMenu } from '../../ui/Menu';
import shell from '../shell/shell.module.css';
import { commitMenu } from './actions';
import { Graph, LANE_W } from './Graph';
import { Refs } from './Refs';
import css from './history.module.css';

const ROW_H = 26;
const MAX_LANES = 16; // wider graphs are clipped

/** Virtualized commit list with graph; loads the next page near the end. */
export function LogList() {
  let scroller!: HTMLDivElement;
  const list = logStore.commits;

  const lanes = createMemo(() => {
    let max = 0;
    for (const c of list()) {
      max = Math.max(max, c.graph.col, ...c.graph.bottom.map(([, b]) => b), ...c.graph.top.map(([a]) => a));
    }
    return Math.min(MAX_LANES, max + 1);
  });
  const graphW = () => lanes() * LANE_W + 4;

  const virt = createVirtualizer({
    get count() {
      return list().length;
    },
    getScrollElement: () => scroller,
    estimateSize: () => ROW_H,
    overscan: 20,
  });

  // Near the end: fetch the next page.
  createEffect(() => {
    const items = virt.getVirtualItems();
    const last = items[items.length - 1];
    if (last && last.index > list().length - 60 && logStore.more()) void logStore.loadMore();
  });

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const i = list().findIndex((c) => c.oid === logStore.sel());
    const next = list()[Math.min(list().length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (next) {
      void logStore.select(next.oid);
      virt.scrollToIndex(list().indexOf(next), { align: 'auto' });
    }
  }

  return (
    <section class={css.log} style={{ height: `${ui.logH}px` }}>
      <div class={shell.head}>
        <span class={css.title}>
          History <span class={css.count}>{list().length}{logStore.more() ? '+' : ''}</span>
        </span>
        <label class={css.check}>
          <input type="checkbox" checked={ui.logAll} onChange={(e) => setUi('logAll', e.currentTarget.checked)} />
          All branches
        </label>
        <span class={shell.spacer} />
        <Show when={logStore.ms()}>
          <span class={css.ms}>{logStore.ms()} ms</span>
        </Show>
        <IconButton icon="refresh" label="Reload history" onClick={() => logStore.load()} />
      </div>
      <div ref={scroller} class={css.scroll} tabindex="0" role="listbox" aria-label="Commits" onKeyDown={onKey}>
        <Show
          when={list().length}
          fallback={<div class={shell.empty}>{logStore.loading() ? 'Loading…' : <b>No commits yet</b>}</div>}
        >
          <div style={{ height: `${virt.getTotalSize()}px`, position: 'relative' }}>
            <For each={virt.getVirtualItems()}>
              {(v) => (
                <Show when={list()[v.index]} keyed>
                  {(c) => <Row c={c} top={v.start} graphW={graphW()} />}
                </Show>
              )}
            </For>
          </div>
        </Show>
      </div>
    </section>
  );
}

function Row(props: { c: Commit; top: number; graphW: number }) {
  const c = () => props.c;
  const sel = () => logStore.sel() === c().oid;
  const head = () => c().refs.some((r) => r.current || r.kind === 'head');
  return (
    <div
      class={css.row}
      classList={{ [css.sel]: sel() }}
      style={{ transform: `translateY(${props.top}px)` }}
      role="option"
      aria-selected={sel()}
      onClick={() => void logStore.select(c().oid)}
      onContextMenu={(e) => {
        e.preventDefault();
        void logStore.select(c().oid);
        openMenu(e, commitMenu(c()));
      }}
    >
      <div class={css.graph} style={{ width: `${props.graphW}px` }}>
        <Graph g={c().graph} width={props.graphW} h={ROW_H} head={head()} />
      </div>
      <span class={css.subject}>
        <Refs refs={c().refs} />
        <span class={css.text}>{c().subject}</span>
      </span>
      <span class={css.author}>{c().author}</span>
      <span class={css.date} title={when(c().date)}>
        {ago(c().date)}
      </span>
      <span class={css.oid}>{c().short}</span>
    </div>
  );
}
