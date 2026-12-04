import { createRoot, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import css from './overlay.module.css';

export interface MenuItem {
  label: string;
  run: () => void;
  danger?: boolean;
  disabled?: boolean;
}
/** `null` draws a separator. */
export type MenuEntry = MenuItem | null;

interface MenuState {
  x: number;
  y: number;
  items: MenuEntry[];
}

const menu = createRoot(() => createSignal<MenuState | null>(null));

/** Open a context menu at the pointer. Use from `onContextMenu`. */
export function openMenu(e: MouseEvent, items: MenuEntry[]) {
  e.preventDefault();
  menu[1]({ x: e.clientX, y: e.clientY, items });
}

const close = () => menu[1](null);

/** Mount once at the app root. */
export function MenuHost() {
  onMount(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', esc);
    window.addEventListener('blur', close);
    onCleanup(() => {
      window.removeEventListener('keydown', esc);
      window.removeEventListener('blur', close);
    });
  });

  return (
    <Show when={menu[0]()}>
      {(m) => (
        <div class={css.backdrop} onPointerDown={close} onContextMenu={(e) => (e.preventDefault(), close())}>
          <div
            class={css.menu}
            role="menu"
            // Keep the menu on screen near the right/bottom edges.
            style={{
              left: `${Math.min(m().x, window.innerWidth - 220)}px`,
              top: `${Math.min(m().y, window.innerHeight - 32 * m().items.length - 16)}px`,
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <For each={m().items}>
              {(it) =>
                it ? (
                  <button
                    role="menuitem"
                    class={css.menuItem}
                    classList={{ [css.danger]: it.danger }}
                    disabled={it.disabled}
                    onClick={() => {
                      close();
                      it.run();
                    }}
                  >
                    {it.label}
                  </button>
                ) : (
                  <div class={css.sep} />
                )
              }
            </For>
          </div>
        </div>
      )}
    </Show>
  );
}
