import { Match, Show, Switch } from 'solid-js';
import { langName } from '../../editor/lang';
import { Viewer } from '../../editor/Viewer';
import { fileStore } from '../../stores/files';
import shell from '../shell/shell.module.css';
import css from './view.module.css';

export function fmtSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Read-only file view with syntax highlight (off for big files). */
export function FileView() {
  const blob = fileStore.blob;
  const path = () => fileStore.sel() ?? '';
  const dir = () => path().slice(0, path().lastIndexOf('/') + 1);
  const base = () => path().slice(path().lastIndexOf('/') + 1);

  return (
    <Show
      when={fileStore.sel()}
      fallback={
        <div class={shell.empty}>
          <b>No file selected</b>
          Pick a file in the sidebar's Files tree.
        </div>
      }
    >
      <div class={css.head}>
        <span class={css.path}>
          <span class={css.dir}>{dir()}</span>
          {base()}
        </span>
        <Show when={blob()?.path === path() && blob()}>
          {(b) => (
            <>
              <span class={css.badge}>{fmtSize(b().size)}</span>
              <Show when={langName(b().path)}>
                <span class={css.badge}>{langName(b().path)}</span>
              </Show>
              <Show when={b().big}>
                <span class={css.warn}>Large file · highlighting off</span>
              </Show>
            </>
          )}
        </Show>
        <span class={shell.spacer} />
        <span class={css.badge}>Read-only</span>
      </div>
      <div class={css.body}>
        <Switch>
          <Match when={fileStore.reading() || blob()?.path !== path()}>
            <div class={shell.empty}>Loading…</div>
          </Match>
          <Match when={blob()?.binary}>
            <div class={shell.empty}>
              <b>Binary file</b>
              {fmtSize(blob()!.size)} · not shown as text
            </div>
          </Match>
          <Match when={blob()?.text == null}>
            <div class={shell.empty}>
              <b>File too large to open</b>
              {fmtSize(blob()!.size)}
            </div>
          </Match>
          <Match when={blob()}>
            {(b) => <Viewer path={b().path} text={b().text!} plain={b().big} />}
          </Match>
        </Switch>
      </div>
    </Show>
  );
}
