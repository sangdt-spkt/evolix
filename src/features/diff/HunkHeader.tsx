import { Show } from 'solid-js';
import type { Hunk } from '../../ipc/types';
import { diffStore } from '../../stores/diff';
import { statusStore } from '../../stores/status';
import { confirm } from '../../ui/Dialog';
import css from './diff.module.css';

/**
 * `@@ -a,b +c,d @@` row with hunk actions for the current area.
 * Takes the hunk itself (not an index into the store): while switching files
 * the store already holds the next diff but old rows have not unmounted yet.
 */
export function HunkHeader(props: { idx: number; hunk: Hunk; actions: boolean }) {
  const h = () => props.hunk;
  const area = () => (props.actions ? statusStore.cur()?.area : undefined);
  // Hunk patches need one path on both sides and a real index entry.
  const can = () => !statusStore.cur()?.change.orig && !diffStore.busy();

  async function discard() {
    const ok = await confirm({
      title: 'Discard this hunk?',
      msg: 'The change is removed from your working tree. This cannot be undone.',
      ok: 'Discard',
      danger: true,
    });
    if (ok) await diffStore.hunk(props.idx, 'discard');
  }

  return (
    <div class={css.hunk}>
      <span class={css.hunkText}>
        @@ -{h().oldStart},{h().oldLen} +{h().newStart},{h().newLen} @@
      </span>
      <span class={css.hunkActs}>
        <Show when={area() === 'unstaged'}>
          <button class={css.hunkBtn} disabled={!can()} onClick={discard}>
            Discard
          </button>
          <button class={css.hunkBtn} disabled={!can()} onClick={() => diffStore.hunk(props.idx, 'stage')}>
            Stage hunk
          </button>
        </Show>
        <Show when={area() === 'staged'}>
          <button class={css.hunkBtn} disabled={!can()} onClick={() => diffStore.hunk(props.idx, 'unstage')}>
            Unstage hunk
          </button>
        </Show>
      </span>
    </div>
  );
}
