import { createVirtualizer } from '@tanstack/solid-virtual';
import { For, Show } from 'solid-js';
import { fileStore, type TreeRow } from '../../stores/files';
import { Icon } from '../../ui/Icon';
import css from './tree.module.css';

const ROW_H = 24;
const INDENT = 14;

/** Lazy, virtualized worktree tree. Only visible rows are in the DOM. */
export function FileTree() {
  let scroller!: HTMLDivElement;
  const rows = fileStore.rows;

  const virt = createVirtualizer({
    get count() {
      return rows().length;
    },
    getScrollElement: () => scroller,
    estimateSize: () => ROW_H,
    overscan: 12,
  });

  return (
    <div class={css.wrap}>
      <input
        class={css.filter}
        placeholder="Filter loaded files…"
        aria-label="Filter files"
        value={fileStore.filter()}
        onInput={(e) => fileStore.setFilter(e.currentTarget.value)}
        spellcheck={false}
      />
      <div ref={scroller} class={css.scroll} role="tree" aria-label="Files">
        <div style={{ height: `${virt.getTotalSize()}px`, position: 'relative' }}>
          <For each={virt.getVirtualItems()}>
            {(v) => (
              <Show when={rows()[v.index]}>
                {(r) => <Row row={r()} top={v.start} flat={!!fileStore.filter()} />}
              </Show>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

function Row(props: { row: TreeRow; top: number; flat: boolean }) {
  const e = () => props.row.entry;
  const click = () => (e().dir ? fileStore.toggle(e().path) : fileStore.openFile(e().path));

  return (
    <button
      class={css.row}
      classList={{ [css.sel]: fileStore.sel() === e().path }}
      role="treeitem"
      aria-expanded={e().dir ? props.row.open : undefined}
      style={{ top: `${props.top}px`, 'padding-left': `${8 + props.row.depth * INDENT}px` }}
      title={e().path}
      onClick={click}
    >
      <span class={css.caret} classList={{ [css.down]: props.row.open }}>
        {e().dir && <Icon name="caret" size={12} />}
      </span>
      <span class={e().dir ? css.dirIcon : css.fileIcon}>
        <Icon name={e().dir ? 'folder' : 'file'} size={14} />
      </span>
      <span class={css.name}>{e().name}</span>
      <Show when={props.flat}>
        <span class={css.dir}>{e().path.slice(0, -e().name.length - 1)}</span>
      </Show>
    </button>
  );
}
