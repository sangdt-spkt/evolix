import { For, Show } from 'solid-js';
import { termStore } from '../../stores/term';
import { resize, setUi, ui } from '../../stores/ui';
import { IconButton } from '../../ui/Button';
import { Resizer } from '../../ui/Resizer';
import { TermView } from './TermView';
import css from './terminal.module.css';

/**
 * Bottom panel: terminal tabs. Hidden (not unmounted) when toggled off, so
 * shells and scrollback survive; closing a tab kills its shell.
 */
export default function TermPanel() {
  const st = termStore.state;
  const closeTab = (e: MouseEvent, key: number) => {
    e.stopPropagation();
    termStore.close(key);
  };

  return (
    <>
      <Show when={ui.term}>
        <Resizer axis="y" invert label="Resize terminal" size={ui.termH} onSize={(px) => resize('termH', px)} />
      </Show>
      <section
        class={css.panel}
        classList={{ [css.hidden]: !ui.term }}
        style={{ height: `${ui.termH}px` }}
        aria-label="Terminal"
      >
        <div class={css.tabs} role="tablist">
          <For each={st.tabs}>
            {(t) => (
              <button
                type="button"
                role="tab"
                class={css.tab}
                aria-selected={st.active === t.key}
                title={t.title}
                onClick={() => termStore.setActive(t.key)}
                onAuxClick={(e) => e.button === 1 && closeTab(e, t.key)}
              >
                <span class={css.title} classList={{ [css.exited]: t.exit !== undefined }}>
                  {t.title}
                </span>
                <span class={css.x} role="button" aria-label="Close terminal" onClick={(e) => closeTab(e, t.key)}>
                  ×
                </span>
              </button>
            )}
          </For>
          <IconButton icon="plus" label="New terminal" onClick={() => termStore.add()} />
          <div class={css.spacer} />
          <IconButton icon="chevron" label="Hide panel (Ctrl+`)" onClick={() => setUi('term', false)} />
        </div>
        <div class={css.views}>
          <For each={st.tabs}>{(t) => <TermView tab={t} active={st.active === t.key} />}</For>
        </div>
      </section>
    </>
  );
}
