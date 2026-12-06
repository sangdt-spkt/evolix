import { For } from 'solid-js';
import type { RefLabel } from '../../ipc/types';
import css from './history.module.css';

/** Branch / tag badges in front of a commit subject. */
export function Refs(props: { refs: RefLabel[] }) {
  return (
    <For each={props.refs}>
      {(r) => (
        <span class={`${css.ref} ${css[r.kind]}`} classList={{ [css.current]: r.current }} title={r.name}>
          {r.kind === 'tag' ? '🏷 ' : ''}
          {r.name}
        </span>
      )}
    </For>
  );
}
