import { Show } from 'solid-js';
import { repoStore } from '../../stores/repo';
import { statusStore } from '../../stores/status';
import css from './shell.module.css';

export function StatusBar() {
  const repo = repoStore.repo;
  return (
    <footer class={css.status}>
      <Show when={repo()} fallback={<span>No repository</span>}>
        {(r) => (
          <>
            <span>⎇ {r().head.branch ?? `detached @ ${r().head.oid ?? '?'}`}</span>
            <Show when={r().head.oid}>
              <span class="mono">{r().head.oid}</span>
            </Show>
            <Show when={statusStore.status()}>
              {(s) => (
                <span>
                  {s().staged.length} staged · {s().unstaged.length} unstaged · {s().untracked.length} untracked
                  {s().conflicts.length ? ` · ${s().conflicts.length} conflicts` : ''}
                </span>
              )}
            </Show>
            <span class={css.spacer} />
            <Show when={statusStore.status()}>{(s) => <span>status {s().ms} ms</span>}</Show>
            <span class={css.path}>{r().root}</span>
          </>
        )}
      </Show>
    </footer>
  );
}
