import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { repoStore } from '../../stores/repo';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import css from './RepoMenu.module.css';

/** Repo switcher: recent repos, open, close. */
export function RepoMenu() {
  const [open, setOpen] = createSignal(false);
  let box!: HTMLDivElement;

  onMount(() => {
    const outside = (e: PointerEvent) => {
      if (open() && !box.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    onCleanup(() => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    });
  });

  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div class={css.box} ref={box}>
      <Button onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open()}>
        {repoStore.repo()?.name ?? 'No repository'}
        <Icon name="chevron" size={12} />
      </Button>
      <Show when={open()}>
        <div class={css.menu} role="menu">
          <div class={css.title}>Recent</div>
          <For each={repoStore.recent()} fallback={<div class={css.none}>No recent repositories</div>}>
            {(r) => (
              <button
                role="menuitem"
                class={css.item}
                classList={{ [css.cur]: r.root === repoStore.repo()?.root }}
                onClick={pick(() => repoStore.open(r.root))}
              >
                <Icon name="folder" size={14} />
                <span class={css.name}>{r.name}</span>
                <span class={css.root}>{r.root}</span>
              </button>
            )}
          </For>
          <div class={css.sep} />
          <button role="menuitem" class={css.item} onClick={pick(repoStore.pick)}>
            <Icon name="plus" size={14} />
            <span class={css.name}>Open repository…</span>
            <kbd class={css.kbd}>Ctrl O</kbd>
          </button>
          <Show when={repoStore.repo()}>
            <button role="menuitem" class={css.item} onClick={pick(repoStore.close)}>
              <Icon name="close" size={14} />
              <span class={css.name}>Close repository</span>
            </button>
          </Show>
        </div>
      </Show>
    </div>
  );
}
