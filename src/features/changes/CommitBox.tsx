import { Show } from 'solid-js';
import { commitStore } from '../../stores/commit';
import { statusStore } from '../../stores/status';
import { Button } from '../../ui/Button';
import shell from '../shell/shell.module.css';
import css from './changes.module.css';

/** Message + amend / sign-off + Commit. Ctrl+Enter commits. */
export function CommitBox() {
  const s = commitStore;
  const staged = () => statusStore.lists().staged.length;
  const label = () => {
    if (s.amend()) return 'Amend commit';
    return staged() ? `Commit ${staged()} file${staged() > 1 ? 's' : ''}` : 'Commit';
  };
  const hint = () => {
    if (!staged() && !s.amend()) return 'Stage changes to commit';
    if (!s.msg().trim()) return 'Write a commit message';
    return 'Commit (Ctrl+Enter)';
  };
  // First line over 72 chars: show the count as a soft warning.
  const subjectLen = () => s.msg().split('\n', 1)[0].length;

  return (
    <div class={shell.foot}>
      <textarea
        class={shell.msg}
        placeholder={s.amend() ? 'Amend message…' : 'Commit message…'}
        aria-label="Commit message"
        value={s.msg()}
        onInput={(e) => s.setMsg(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void s.commit();
          }
        }}
      />
      <div class={css.commitOpts}>
        <label class={css.check}>
          <input type="checkbox" checked={s.amend()} onChange={(e) => void s.setAmend(e.currentTarget.checked)} />
          Amend
        </label>
        <label class={css.check}>
          <input type="checkbox" checked={s.signoff()} onChange={(e) => s.setSignoff(e.currentTarget.checked)} />
          Sign-off
        </label>
        <span class={shell.spacer} />
        <Show when={subjectLen() > 72}>
          <span class={css.warn} title="Subject lines are easier to read under 72 characters">
            {subjectLen()}/72
          </span>
        </Show>
      </div>
      <Button kind="primary" disabled={!s.canCommit()} title={hint()} onClick={() => void s.commit()}>
        {s.busy() ? 'Committing…' : label()}
      </Button>
    </div>
  );
}
