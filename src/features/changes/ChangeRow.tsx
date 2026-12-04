import { Match, Show, Switch } from 'solid-js';
import type { Area } from '../../ipc/types';
import { fileStore } from '../../stores/files';
import { keyOf, statusStore, type Item } from '../../stores/status';
import { Icon } from '../../ui/Icon';
import { openMenu } from '../../ui/Menu';
import { allOf, confirmDiscard, menuFor, pick, toggleStage } from './actions';
import type { Row } from './rows';
import { TITLES } from './rows';
import css from './changes.module.css';

const INDENT = 14;

export function ChangeRow(props: { row: Row; top: number; order: Item[]; flat: boolean; onToggle: (key: string) => void }) {
  return (
    <div class={css.slot} style={{ top: `${props.top}px` }}>
      <Switch>
        <Match when={props.row.kind === 'group' && props.row}>
          {(r) => <GroupRow area={r().area} count={r().count} open={r().open} onToggle={() => props.onToggle(r().area)} />}
        </Match>
        <Match when={props.row.kind === 'dir' && props.row}>
          {(r) => (
            <button
              class={css.row}
              style={{ 'padding-left': `${8 + r().depth * INDENT}px` }}
              onClick={() => props.onToggle(`${r().area}:${r().path}`)}
            >
              <span class={css.caret} classList={{ [css.down]: r().open }}>
                <Icon name="caret" size={12} />
              </span>
              <span class={css.dirIcon}>
                <Icon name="folder" size={14} />
              </span>
              <span class={css.name}>{r().name}</span>
            </button>
          )}
        </Match>
        <Match when={props.row.kind === 'file' && props.row}>
          {(r) => <FileRow item={{ area: r().area, change: r().change }} depth={r().depth} order={props.order} flat={props.flat} />}
        </Match>
      </Switch>
    </div>
  );
}

function GroupRow(props: { area: Area; count: number; open: boolean; onToggle: () => void }) {
  const staged = () => props.area === 'staged';
  const canDiscard = () => props.area === 'unstaged' || props.area === 'untracked';
  return (
    <div class={css.group} classList={{ [css.conflict]: props.area === 'conflict' }}>
      <button class={css.groupBtn} aria-expanded={props.open} onClick={props.onToggle}>
        <span class={css.caret} classList={{ [css.down]: props.open }}>
          <Icon name="caret" size={12} />
        </span>
        {TITLES[props.area]} · {props.count}
      </button>
      <Show when={canDiscard()}>
        <button class={css.act} title="Discard all" aria-label={`Discard all ${TITLES[props.area]}`} onClick={() => confirmDiscard(allOf(props.area))}>
          <Icon name="undo" size={14} />
        </button>
      </Show>
      <Show when={props.area !== 'conflict'}>
        <button class={css.groupAct} onClick={() => toggleStage(allOf(props.area))} disabled={statusStore.busy()}>
          {staged() ? 'Unstage all' : 'Stage all'}
        </button>
      </Show>
    </div>
  );
}

const CODE_CLASS: Record<string, string> = { M: css.m, A: css.a, D: css.d, U: css.u, '?': css.q, R: css.r, C: css.r, T: css.m };

function FileRow(props: { item: Item; depth: number; order: Item[]; flat: boolean }) {
  const c = () => props.item.change;
  const key = () => keyOf(props.item.area, c().path);
  const name = () => c().path.slice(c().path.lastIndexOf('/') + 1);
  const dir = () => c().path.slice(0, Math.max(0, c().path.lastIndexOf('/')));
  const isCur = () => {
    const cur = statusStore.cur();
    return cur?.area === props.item.area && cur.change.path === c().path;
  };
  const staged = () => props.item.area === 'staged';

  return (
    <div
      class={css.file}
      classList={{ [css.cur]: isCur(), [css.picked]: statusStore.picked().has(key()) }}
      style={{ 'padding-left': `${8 + props.depth * INDENT}px` }}
      title={c().orig ? `${c().orig} → ${c().path}` : c().path}
      onClick={(e) => pick(e, props.item, props.order)}
      onDblClick={() => c().code !== 'D' && fileStore.openFile(c().path)}
      onContextMenu={(e) => openMenu(e, menuFor(props.item))}
    >
      <span class={`${css.code} ${CODE_CLASS[c().code] ?? ''}`}>{c().code === '?' ? 'U' : c().code}</span>
      <span class={css.name}>{name()}</span>
      <Show when={props.flat && dir()}>
        <span class={css.dir}>{dir()}</span>
      </Show>
      <span class={css.acts}>
        <Show when={props.item.area === 'unstaged' || props.item.area === 'untracked'}>
          <button
            class={css.act}
            aria-label={`Discard ${c().path}`}
            title="Discard"
            onClick={(e) => (e.stopPropagation(), confirmDiscard([props.item]))}
          >
            <Icon name="undo" size={14} />
          </button>
        </Show>
        <Show when={props.item.area !== 'conflict'}>
          <button
            class={css.act}
            aria-label={`${staged() ? 'Unstage' : 'Stage'} ${c().path}`}
            title={staged() ? 'Unstage' : 'Stage'}
            onClick={(e) => (e.stopPropagation(), toggleStage([props.item]))}
          >
            <Icon name={staged() ? 'minus' : 'plus'} size={14} />
          </button>
        </Show>
      </span>
    </div>
  );
}
