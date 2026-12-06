import { Show } from 'solid-js';
import { branchStore } from '../../stores/branches';
import { netStore } from '../../stores/net';
import { setUi, ui } from '../../stores/ui';
import { Button } from '../../ui/Button';
import { confirm } from '../../ui/Dialog';
import { openMenu } from '../../ui/Menu';
import css from './shell.module.css';

const RUNNING = { fetch: 'Fetching', pull: 'Pulling', push: 'Pushing' } as const;

/** Fetch / Pull / Push, with ahead/behind counts; becomes a progress chip while running. */
export function NetButtons() {
  const cur = () => branchStore.local().find((b) => b.head);
  const net = netStore;

  const pull = () => net.run({ kind: 'pull', rebase: ui.pullRebase });
  const push = () => net.run({ kind: 'push', force: false });

  async function forcePush() {
    const ok = await confirm({
      title: 'Force push?',
      msg: 'Overwrites the remote branch with yours (--force-with-lease: refused if someone else pushed meanwhile).',
      ok: 'Force push',
      danger: true,
    });
    if (ok) void net.run({ kind: 'push', force: true });
  }

  const pullMenu = (e: MouseEvent) =>
    openMenu(e, [
      { label: `${ui.pullRebase ? '✓ ' : ''}Pull with rebase`, run: () => setUi('pullRebase', true) },
      { label: `${ui.pullRebase ? '' : '✓ '}Pull with merge`, run: () => setUi('pullRebase', false) },
    ]);

  return (
    <Show
      when={net.op()}
      fallback={
        <>
          <Button kind="ghost" onClick={() => net.run({ kind: 'fetch' })} title="Fetch all remotes (prune)">
            Fetch
          </Button>
          <Button
            kind="ghost"
            onClick={pull}
            onContextMenu={(e) => {
              e.preventDefault();
              pullMenu(e);
            }}
            title={`Pull (${ui.pullRebase ? 'rebase' : 'merge'}) — right-click for options`}
          >
            Pull
            <Show when={cur()?.behind}>
              <span class={css.behind}>↓{cur()!.behind}</span>
            </Show>
          </Button>
          <Button
            kind="primary"
            onClick={push}
            onContextMenu={(e) => {
              e.preventDefault();
              openMenu(e, [{ label: 'Force push (with lease)…', danger: true, run: () => void forcePush() }]);
            }}
            title={cur()?.upstream ? `Push to ${cur()!.upstream} — right-click for force push` : 'Push and set upstream'}
          >
            Push
            <Show when={cur()?.ahead}>
              <span class={css.aheadOn}>↑{cur()!.ahead}</span>
            </Show>
          </Button>
        </>
      }
    >
      {(op) => (
        <div class={css.net} role="status">
          <span>{RUNNING[op()]}…</span>
          <Show when={net.progress()}>
            {(p) => (
              <span class={css.dim}>
                {p().phase} {p().pct ?? ''}
                {p().pct != null ? '%' : ''}
              </span>
            )}
          </Show>
          <div class={css.netBar}>
            <div style={{ width: `${net.progress()?.pct ?? 0}%` }} />
          </div>
          <button class={css.netStop} aria-label="Cancel" title="Cancel" onClick={net.cancel}>
            ✕
          </button>
        </div>
      )}
    </Show>
  );
}
