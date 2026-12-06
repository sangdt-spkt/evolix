import { createVirtualizer } from '@tanstack/solid-virtual';
import { For, Show } from 'solid-js';
import type { CommitFile, CommitInfo } from '../../ipc/types';
import { logStore } from '../../stores/log';
import { ui } from '../../stores/ui';
import { Button } from '../../ui/Button';
import { when } from '../../ui/format';
import { openMenu } from '../../ui/Menu';
import shell from '../shell/shell.module.css';
import { checkout, commitMenu, newBranch, pick, undo } from './actions';
import css from './history.module.css';

const FILE_H = 26;

/** Header, message, actions and changed files of the selected commit. */
export function CommitDetail() {
  return (
    <section class={css.detail} style={{ width: `${ui.detailW}px` }}>
      <Show
        when={logStore.info()}
        fallback={<div class={shell.empty}>{logStore.sel() ? 'Loading…' : <b>Select a commit</b>}</div>}
      >
        {(i) => <Info info={i()} />}
      </Show>
    </section>
  );
}

function Info(props: { info: CommitInfo }) {
  const i = () => props.info;
  const subject = () => i().message.split('\n', 1)[0];
  const body = () => i().message.slice(subject().length).trim();
  const target = () => ({ oid: i().oid, parents: i().parents, short: i().oid.slice(0, 7), subject: subject() });

  return (
    <>
      <div class={css.info}>
        <div class={css.subjectBig}>{subject()}</div>
        <Show when={body()}>
          <pre class={css.body}>{body()}</pre>
        </Show>
        <dl class={css.meta}>
          <dt>Author</dt>
          <dd title={i().email}>
            {i().author} · {when(i().date)}
          </dd>
          <Show when={i().committer !== i().author || i().commitDate !== i().date}>
            <dt>Committer</dt>
            <dd>
              {i().committer} · {when(i().commitDate)}
            </dd>
          </Show>
          <dt>Commit</dt>
          <dd class="mono">
            <button class={css.link} title="Copy hash" onClick={() => void navigator.clipboard.writeText(i().oid)}>
              {i().oid.slice(0, 12)}
            </button>
          </dd>
          <Show when={i().parents.length}>
            <dt>Parent{i().parents.length > 1 ? 's' : ''}</dt>
            <dd class="mono">
              <For each={i().parents}>
                {(p) => (
                  <button class={css.link} onClick={() => void logStore.select(p)}>
                    {p.slice(0, 7)}
                  </button>
                )}
              </For>
            </dd>
          </Show>
        </dl>
        <div class={css.acts}>
          <Button onClick={() => void checkout(target())}>Checkout</Button>
          <Button onClick={() => void pick(target())}>Cherry-pick</Button>
          <Button onClick={() => void undo(target())}>Revert</Button>
          <Button icon="plus" onClick={() => void newBranch(target())}>
            Branch
          </Button>
          <Button kind="ghost" onClick={(e) => openMenu(e, commitMenu(target()))} aria-label="More actions">
            ⋯
          </Button>
        </div>
      </div>
      <div class={css.filesHead}>
        {i().files.length} file{i().files.length === 1 ? '' : 's'} changed
        <Show when={i().parents.length > 1}>
          <span class={css.dim}> · vs first parent</span>
        </Show>
      </div>
      <Files files={i().files} />
    </>
  );
}

function Files(props: { files: CommitFile[] }) {
  let scroller!: HTMLDivElement;
  const virt = createVirtualizer({
    get count() {
      return props.files.length;
    },
    getScrollElement: () => scroller,
    estimateSize: () => FILE_H,
    overscan: 10,
  });

  return (
    <div ref={scroller} class={css.scroll}>
      <div style={{ height: `${virt.getTotalSize()}px`, position: 'relative' }}>
        <For each={virt.getVirtualItems()}>
          {(v) => (
            <Show when={props.files[v.index]} keyed>
              {(f) => <FileRow f={f} top={v.start} />}
            </Show>
          )}
        </For>
      </div>
    </div>
  );
}

function FileRow(props: { f: CommitFile; top: number }) {
  const f = () => props.f;
  const cut = () => f().path.lastIndexOf('/') + 1;
  const sel = () => logStore.file()?.path === f().path;
  return (
    <button
      class={css.file}
      classList={{ [css.sel]: sel() }}
      style={{ transform: `translateY(${props.top}px)` }}
      title={f().oldPath ? `${f().oldPath} → ${f().path}` : f().path}
      onClick={() => void logStore.openFile(f())}
    >
      <span class={`${css.code} ${css[`c${f().code}`] ?? ''}`}>{f().code}</span>
      <span class={css.fname}>{f().path.slice(cut())}</span>
      <span class={css.fdir}>{f().path.slice(0, cut())}</span>
      <span class={css.stat}>
        <Show when={f().added != null} fallback={<span class={css.dim}>bin</span>}>
          <span class={css.plus}>+{f().added}</span> <span class={css.minus}>−{f().removed}</span>
        </Show>
      </span>
    </button>
  );
}
