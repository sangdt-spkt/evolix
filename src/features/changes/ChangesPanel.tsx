import { resize, ui } from '../../stores/ui';
import { Button } from '../../ui/Button';
import { Resizer } from '../../ui/Resizer';
import css from '../shell/shell.module.css';

/** Working changes + commit box. Status list lands in Phase 2, commit in Phase 4. */
export function ChangesPanel() {
  return (
    <>
      <section class={`${css.pane} ${css.sunk}`} style={{ width: `${ui.changesW}px` }}>
        <div class={css.head}>Changes</div>
        <div class={css.empty}>
          <b>No status yet</b>
          Staged, unstaged and untracked files arrive in Phase 2.
        </div>
        <div class={css.foot}>
          <textarea class={css.msg} placeholder="Commit message…" aria-label="Commit message" disabled />
          <Button kind="primary" disabled title="Coming in Phase 4">
            Commit
          </Button>
        </div>
      </section>
      <Resizer axis="x" label="Resize changes panel" size={ui.changesW} onSize={(px) => resize('changesW', px)} />
    </>
  );
}
