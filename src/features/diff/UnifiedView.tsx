import { createVirtualizer } from '@tanstack/solid-virtual';
import { createEffect, createMemo, For, on, Show } from 'solid-js';
import type { FileDiff } from '../../ipc/types';
import { codeLineH } from '../../stores/ui';
import { Code } from './Code';
import type { Spans } from './highlight';
import { HunkHeader } from './HunkHeader';
import { unifiedRows } from './rows';
import type { Nav } from './nav';
import css from './diff.module.css';

/** One panel: old lines (red) above new lines (green). No wrap; scrolls sideways. */
export function UnifiedView(props: { diff: FileDiff; spans: Spans | null; actions: boolean; nav: (n: Nav) => void }) {
  let scroller!: HTMLDivElement;
  const rows = createMemo(() => unifiedRows(props.diff));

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
                if (row.t === 'hunk') {
                  return (
                    <div class={css.row} style={{ top: `${v.start}px` }}>
                      <HunkHeader idx={row.idx} hunk={row.hunk} actions={props.actions} />
                    </div>
                  );
                }
                const l = row.line;
                const spans = () => (l.kind === 'del' ? props.spans?.old.get(l.old!) : props.spans?.new.get(l.new!));
                return (
                  <div class={`${css.row} ${css[l.kind]}`} style={{ top: `${v.start}px` }}>
                    <span class={css.no}>{l.old ?? ''}</span>
                    <span class={css.no}>{l.new ?? ''}</span>
                    <span class={css.sign}>{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ''}</span>
                    <Code line={l} spans={spans()} />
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
