import { Show } from 'solid-js';
import css from './diff.module.css';

/** `dir/` dimmed + file name; `orig → ` prefix for renames. */
export function PathLabel(props: { path: string; orig?: string | null }) {
  const cut = () => props.path.lastIndexOf('/') + 1;
  return (
    <span class={css.path} title={props.path}>
      <Show when={props.orig}>
        <span class={css.dir}>{props.orig} → </span>
      </Show>
      <span class={css.dir}>{props.path.slice(0, cut())}</span>
      {props.path.slice(cut())}
    </span>
  );
}
