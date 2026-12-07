import { createVirtualizer } from '@tanstack/solid-virtual';
import { createEffect, createMemo, For, on, Show } from 'solid-js';
import type { DiffLine, FileDiff } from '../../ipc/types';
import { codeLineH } from '../../stores/ui';
import { Code } from './Code';
import type { Spans } from './highlight';
import { HunkHeader } from './HunkHeader';
import type { Nav } from './nav';
import { splitRows } from './rows';
import css from './diff.module.css';

/**
 * Two panels: left = before, right = after, one shared scroll so rows stay
 * aligned. Long lines wrap; rows are measured so the virtual list stays exact.
 */
export function SplitView(props: { diff: FileDiff; spans: Spans | null; actions: boolean; nav: (n: Nav) => void }) {
  let scroller!: HTMLDivElement;
  const rows = createMemo(() => splitRows(props.diff));

  const virt = createVirtualizer({
    get count() {
      return rows().length;
    },
    getScrollElement: () => scroller,
    estimateSize: () => codeLineH(),
    overscan: 20,
  });
  props.nav({ rows, scrollTo: (i) => virt.scrollToIndex(i, { align: 'start' }), offset: () => virt.scrollOffset ?? 0, rowH: codeLineH });
  // Code font size changed in settings: rows are taller / shorter.
  createEffect(on(codeLineH, () => virt.measure(), { defer: true }));

  return (
    <div ref={scroller} class={css.scroll}>
      <div class={css.canvas} style={{ height: `${virt.getTotalSize()}px` }}>
        <For each={virt.getVirtualItems()}>
          {(v) => (
            <Show when={rows()[v.index]} keyed>
              {(row) => {
                return (
                  <div
                    class={css.splitRow}
                    data-index={v.index}
                    ref={(el) => queueMicrotask(() => virt.measureElement(el))}
                    style={{ transform: `translateY(${v.start}px)` }}
                  >
                    {row.t === 'hunk' ? (
                      <HunkHeader idx={row.idx} hunk={row.hunk} actions={props.actions} />
                    ) : (
                      <>
                        <Side line={row.l} side="old" spans={props.spans} />
                        <Side line={row.r} side="new" spans={props.spans} />
                      </>
                    )}
                  </div>
                );
              }}
            </Show>
          )}
        </For>
      </div>
    </div>
  );
}

function Side(props: { line: DiffLine | null; side: 'old' | 'new'; spans: Spans | null }) {
  return (
    <Show when={props.line} fallback={<div class={`${css.half} ${css.filler}`} />}>
      {(l) => {
        const no = () => (props.side === 'old' ? l().old : l().new);
        const kind = () => (l().kind === 'ctx' ? 'ctx' : l().kind);
        return (
          <div class={`${css.half} ${css[kind()]}`}>
            <span class={css.no}>{no()}</span>
            <span class={css.sign}>{l().kind === 'add' ? '+' : l().kind === 'del' ? '−' : ''}</span>
            <Code line={l()} spans={props.spans?.[props.side].get(no()!)} />
          </div>
        );
      }}
    </Show>
  );
}
