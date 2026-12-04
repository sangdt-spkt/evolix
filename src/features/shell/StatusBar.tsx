import { Show } from 'solid-js';
import { repoStore } from '../../stores/repo';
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
            <span class={css.spacer} />
            <span class={css.path}>{r().root}</span>
          </>
        )}
      </Show>
    </footer>
  );
}
