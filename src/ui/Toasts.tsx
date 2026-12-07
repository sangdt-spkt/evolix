import { For } from 'solid-js';
import { toastStore } from '../stores/toast';
import { Icon } from './Icon';
import css from './overlay.module.css';

/** Mount once at the app root. */
export function Toasts() {
  return (
    <div class={css.toasts} role="status" aria-live="polite">
      <For each={toastStore.list()}>
        {(t) => (
          <div
            class={css.toast}
            classList={{ [css.toastErr]: t.kind === 'error' }}
            onMouseEnter={() => toastStore.hold(t.id)}
            onMouseLeave={() => toastStore.release(t)}
          >
            <span class={css.toastMsg}>{t.msg}</span>
            <button class={css.toastX} aria-label="Dismiss" onClick={() => toastStore.dismiss(t.id)}>
              <Icon name="close" size={12} />
            </button>
          </div>
        )}
      </For>
    </div>
  );
}
