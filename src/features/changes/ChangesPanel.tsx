import { createVirtualizer } from '@tanstack/solid-virtual';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { fileStore } from '../../stores/files';
import { statusStore, type Item } from '../../stores/status';
import { resize, setUi, setView, ui } from '../../stores/ui';
import { Button, IconButton } from '../../ui/Button';
import { Resizer } from '../../ui/Resizer';
import shell from '../shell/shell.module.css';
import { confirmDiscard, toggleStage } from './actions';
import { ChangeRow } from './ChangeRow';
import { buildRows } from './rows';
import css from './changes.module.css';

const ROW_H = 28;

/** Working changes (virtualized) + commit box (commit lands in Phase 4). */
export function ChangesPanel() {
  let scroller!: HTMLDivElement;
  const [closed, setClosed] = createSignal(new Set<string>());

  const rows = createMemo(() => buildRows(statusStore.lists(), ui.changesMode, closed()));
  /** Visible files in display order, for Shift-range and arrow keys. */
  const order = createMemo<Item[]>(() =>
    rows().flatMap((r) => (r.kind === 'file' ? [{ area: r.area, change: r.change }] : [])),
  );

  const virt = createVirtualizer({
    get count() {
      return rows().length;
    },
    getScrollElement: () => scroller,
    estimateSize: () => ROW_H,
    overscan: 12,
  });

  const toggle = (key: string) =>
    setClosed((s) => {
      const next = new Set(s);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  function onKey(e: KeyboardEvent) {
    const list = order();
    const cur = statusStore.cur();
    const i = cur ? list.findIndex((x) => x.area === cur.area && x.change.path === cur.change.path) : -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = list[Math.min(list.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) {
        statusStore.setPicked(new Set<string>());
        statusStore.setCur(next);
        const idx = rows().findIndex((r) => r.kind === 'file' && r.area === next.area && r.change.path === next.change.path);
        virt.scrollToIndex(idx, { align: 'auto' });
      }
    } else if (e.key === ' ') {
      void toggleStage(statusStore.selection());
    } else if (e.key === 'Delete') {
      void confirmDiscard(statusStore.selection());
    } else if (e.key === 'Enter' && cur && cur.change.code !== 'D') {
      void fileStore.openFile(cur.change.path);
    } else return;
    e.preventDefault();
  }

  const staged = () => statusStore.lists().staged.length;

  return (
    <>
      <section class={`${shell.pane} ${shell.sunk}`} style={{ width: `${ui.changesW}px` }}>
        <div class={shell.head}>
          <span class={css.title}>
            Changes <span class={css.total}>{statusStore.total()}</span>
          </span>
          <IconButton
            icon={ui.changesMode === 'list' ? 'tree' : 'list'}
            label={ui.changesMode === 'list' ? 'Show as tree' : 'Show as list'}
            onClick={() => setUi('changesMode', (m) => (m === 'list' ? 'tree' : 'list'))}
          />
          <IconButton icon="refresh" label="Refresh status" onClick={statusStore.load} />
        </div>

        <div
          ref={scroller}
          class={css.scroll}
          tabindex="0"
          role="listbox"
          aria-label="Changed files"
          aria-multiselectable="true"
          onKeyDown={onKey}
          onFocus={() => ui.view !== 'changes' && statusStore.cur() && setView('changes')}
        >
          <Show
            when={rows().length}
            fallback={
              <div class={shell.empty}>
                <b>{statusStore.status() ? 'Working tree clean' : 'Loading…'}</b>
              </div>
            }
          >
            <div style={{ height: `${virt.getTotalSize()}px`, position: 'relative' }}>
              <For each={virt.getVirtualItems()}>
                {(v) => (
                  <Show when={rows()[v.index]}>
                    {(r) => (
                      <ChangeRow row={r()} top={v.start} order={order()} flat={ui.changesMode === 'list'} onToggle={toggle} />
                    )}
                  </Show>
                )}
              </For>
            </div>
          </Show>
        </div>

        <div class={shell.foot}>
          <textarea class={shell.msg} placeholder="Commit message…" aria-label="Commit message" disabled />
          <Button kind="primary" disabled title="Coming in Phase 4">
            {staged() ? `Commit ${staged()} file${staged() > 1 ? 's' : ''}` : 'Commit'}
          </Button>
        </div>
      </section>
      <Resizer axis="x" label="Resize changes panel" size={ui.changesW} onSize={(px) => resize('changesW', px)} />
    </>
  );
}
