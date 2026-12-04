import { resize, toggleTerm, ui } from '../../stores/ui';
import { IconButton } from '../../ui/Button';
import { Resizer } from '../../ui/Resizer';
import css from './shell.module.css';

/** Terminal panel. xterm.js + PTY land in Phase 6. */
export function BottomPanel() {
  return (
    <>
      <Resizer axis="y" invert label="Resize terminal" size={ui.termH} onSize={(px) => resize('termH', px)} />
      <section class={css.term} style={{ height: `${ui.termH}px` }} aria-label="Terminal">
        <div class={css.tabs}>
          <span class={css.tab}>Terminal</span>
          <div class={css.spacer} />
          <IconButton icon="close" label="Close terminal" onClick={toggleTerm} />
        </div>
        <div class={css.empty}>Integrated terminal arrives in Phase 6.</div>
      </section>
    </>
  );
}
