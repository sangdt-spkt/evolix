import { createSignal, For, type JSX, Show } from 'solid-js';
import type { Branch } from '../../ipc/types';
import { branchStore } from '../../stores/branches';
import { opStore } from '../../stores/op';
import { repoStore } from '../../stores/repo';
import { confirm, prompt } from '../../ui/Dialog';
import { Icon, type IconName } from '../../ui/Icon';
import { openMenu, type MenuEntry } from '../../ui/Menu';
import css from './branches.module.css';

/** Local branches, remotes (grouped) and tags. Double-click = checkout. */
export function BranchList() {
  return (
    <div class={css.list}>
      <Group title="Local" icon="branch" count={branchStore.local().length} open>
        <For each={branchStore.local()}>{(b) => <Row b={b} />}</For>
      </Group>
      <For each={branchStore.remotes()}>
        {([remote, list]) => (
          <Group title={remote} icon="cloud" count={list.length}>
            <For each={list}>{(b) => <Row b={b} label={b.name.slice(remote.length + 1)} />}</For>
          </Group>
        )}
      </For>
      <Show when={branchStore.tags().length}>
        <Group title="Tags" icon="tag" count={branchStore.tags().length}>
          <For each={branchStore.tags()}>{(b) => <Row b={b} />}</For>
        </Group>
      </Show>
    </div>
  );
}

function Group(props: { title: string; icon: IconName; count: number; open?: boolean; children: JSX.Element }) {
  const [open, setOpen] = createSignal(props.open ?? false);
  return (
    <section>
      <button class={css.group} aria-expanded={open()} onClick={() => setOpen((v) => !v)}>
        <span class={css.caret} classList={{ [css.down]: open() }}>
          <Icon name="caret" size={12} />
        </span>
        <Icon name={props.icon} size={13} />
        <span class={css.groupName}>{props.title}</span>
        <span class={css.count}>{props.count}</span>
      </button>
      <Show when={open()}>{props.children}</Show>
    </section>
  );
}

function Row(props: { b: Branch; label?: string }) {
  const b = () => props.b;
  const track = () => {
    const x = b();
    if (x.gone) return 'gone';
    return [x.ahead && `↑${x.ahead}`, x.behind && `↓${x.behind}`].filter(Boolean).join(' ');
  };

  return (
    <button
      class={css.row}
      classList={{ [css.head]: b().head }}
      title={`${b().name} · ${b().oid} · ${b().subject}`}
      onDblClick={() => !b().head && branchStore.checkout(b())}
      onContextMenu={(e) => openMenu(e, menuFor(b()))}
    >
      <span class={css.dot} />
      <span class={css.name}>{props.label ?? b().name}</span>
      <span class={css.track} classList={{ [css.gone]: b().gone }}>
        {track()}
      </span>
    </button>
  );
}

function menuFor(b: Branch): MenuEntry[] {
  const items: MenuEntry[] = [
    { label: b.kind === 'tag' ? 'Checkout (detached)' : 'Checkout', disabled: b.head, run: () => branchStore.checkout(b) },
    { label: 'New branch from here…', run: () => newBranch(b.name) },
  ];
  const cur = repoStore.repo()?.head.branch ?? 'HEAD';
  items.push(
    null,
    { label: `Merge into ${cur}…`, disabled: b.head, run: () => mergeBranch(b.name, cur) },
    { label: `Rebase ${cur} onto this…`, disabled: b.head, run: () => rebaseOnto(b.name, cur) },
  );
  if (b.kind === 'local') {
    items.push(
      null,
      { label: 'Rename…', run: () => renameBranch(b) },
      { label: 'Delete…', danger: true, disabled: b.head, run: () => deleteBranch(b) },
    );
  }
  items.push(null, { label: 'Copy name', run: () => navigator.clipboard.writeText(b.name) });
  return items;
}

async function mergeBranch(name: string, cur: string) {
  if (await confirm({ title: `Merge ${name} into ${cur}?`, ok: 'Merge' })) await opStore.merge(name);
}

async function rebaseOnto(name: string, cur: string) {
  const ok = await confirm({
    title: `Rebase ${cur} onto ${name}?`,
    msg: `Replays the commits of ${cur} on top of ${name}. Their hashes change.`,
    ok: 'Rebase',
  });
  if (ok) await opStore.rebase(name);
}

export async function newBranch(start: string | null) {
  const res = await prompt({
    title: start ? `New branch from ${start}` : 'New branch',
    ok: 'Create',
    check: { label: 'Switch to the new branch', value: true },
  });
  if (res) await branchStore.create(res.value, start, res.checked);
}

async function renameBranch(b: Branch) {
  const res = await prompt({ title: `Rename ${b.name}`, value: b.name, ok: 'Rename' });
  if (res && res.value !== b.name) await branchStore.rename(b.name, res.value);
}

async function deleteBranch(b: Branch) {
  const res = await confirm({
    title: `Delete ${b.name}?`,
    msg: 'Git refuses to delete a branch that is not fully merged unless you force it.',
    ok: 'Delete',
    danger: true,
    check: { label: 'Force delete (lose unmerged commits)', value: false },
  });
  if (res) await branchStore.remove(b.name, res.checked);
}
