import { onCleanup, onMount } from 'solid-js';
import { setUi, ui } from '../../stores/ui';
import { fromTerminal } from '../../ui/keys';
import { jump, type Nav } from './nav';
import css from './diff.module.css';

/** Layout toggle, whitespace / full-file options and hunk navigation (Alt+↑/↓). */
export function DiffTools(props: { nav: () => Nav | undefined }) {
  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || fromTerminal(e)) return;
      e.preventDefault();
      jump(props.nav(), e.key === 'ArrowDown' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    onCleanup(() => window.removeEventListener('keydown', onKey));
  });

  return (
    <>
      <div class={css.seg} role="group" aria-label="Diff layout">
        <button aria-pressed={ui.diffMode === 'unified'} onClick={() => setUi('diffMode', 'unified')}>
          Unified
        </button>
        <button aria-pressed={ui.diffMode === 'split'} onClick={() => setUi('diffMode', 'split')}>
          Split
        </button>
      </div>
      <button class={css.toggle} aria-pressed={ui.diffWs} title="Ignore whitespace" onClick={() => setUi('diffWs', (v) => !v)}>
        Whitespace
      </button>
      <button class={css.toggle} aria-pressed={ui.diffFull} title="Show the whole file" onClick={() => setUi('diffFull', (v) => !v)}>
        Full file
      </button>
      <button class={css.nav} aria-label="Previous hunk" title="Previous hunk (Alt+↑)" onClick={() => jump(props.nav(), -1)}>
        ↑
      </button>
      <button class={css.nav} aria-label="Next hunk" title="Next hunk (Alt+↓)" onClick={() => jump(props.nav(), 1)}>
        ↓
      </button>
    </>
  );
}
