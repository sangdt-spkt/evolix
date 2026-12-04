import { For, Show } from 'solid-js';
import { repoStore } from '../../stores/repo';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import css from './Welcome.module.css';

/** Shown when no repository is open. */
export function Welcome() {
  return (
    <div class={css.wrap}>
      <div class={css.card}>
        <div class={css.brand}>
          <Icon name="logo" size={28} stroke={2.2} />
          <h1>Evolix</h1>
        </div>
        <p class={css.sub}>Open a git repository to get started.</p>
        <Button kind="primary" icon="folder" onClick={repoStore.pick} disabled={repoStore.busy()}>
          {repoStore.busy() ? 'Opening…' : 'Open repository'}
          <kbd class={css.kbd}>Ctrl O</kbd>
        </Button>

        <Show when={repoStore.err()}>
          <p class={css.err} role="alert">
            {repoStore.err()}
          </p>
        </Show>

        <Show when={repoStore.recent().length > 0}>
          <h2 class={css.label}>Recent</h2>
          <ul class={css.list}>
            <For each={repoStore.recent()}>
              {(r) => (
                <li class={css.row}>
                  <button class={css.open} onClick={() => repoStore.open(r.root)}>
                    <span class={css.name}>{r.name}</span>
                    <span class={css.root}>{r.root}</span>
                  </button>
                  <IconButton icon="close" label={`Remove ${r.name} from recent`} onClick={() => repoStore.forget(r.root)} />
                </li>
              )}
            </For>
          </ul>
        </Show>
      </div>
    </div>
  );
}
