import type { Area } from '../../ipc/types';
import { fileStore } from '../../stores/files';
import { keyOf, statusStore, type Item } from '../../stores/status';
import { confirm } from '../../ui/Dialog';
import type { MenuEntry } from '../../ui/Menu';
import { opStore } from '../../stores/op';
import { setView } from '../../stores/ui';

/** Stage unstaged/untracked items, unstage staged ones. */
export async function toggleStage(items: Item[]) {
  const toStage = items.filter((i) => i.area !== 'staged');
  const toUnstage = items.filter((i) => i.area === 'staged');
  if (toStage.length) await statusStore.stage(toStage);
  if (toUnstage.length) await statusStore.unstage(toUnstage);
}

export async function confirmDiscard(items: Item[]) {
  const list = items.filter((i) => i.area === 'unstaged' || i.area === 'untracked');
  if (!list.length) return;
  const deletes = list.filter((i) => i.area === 'untracked').length;
  const one = list.length === 1 ? list[0].change.path : `${list.length} files`;
  const ok = await confirm({
    title: `Discard changes in ${one}?`,
    msg:
      deletes > 0
        ? `${deletes} untracked file(s) will be deleted. This cannot be undone.`
        : 'Your edits will be lost. This cannot be undone.',
    ok: 'Discard',
    danger: true,
  });
  if (ok) await statusStore.discard(list);
}

/** Group header actions. */
export const allOf = (area: Area): Item[] => statusStore.lists()[area].map((change) => ({ area, change }));

/** Click handling: plain = select one, Ctrl/Cmd = toggle, Shift = range within the area. */
export function pick(e: MouseEvent, item: Item, order: Item[]) {
  const key = keyOf(item.area, item.change.path);
  if (e.ctrlKey || e.metaKey) {
    statusStore.setPicked((s) => {
      const next = new Set(s);
      // First Ctrl-click also keeps the current file in the selection.
      const c = statusStore.cur();
      if (next.size === 0 && c) next.add(keyOf(c.area, c.change.path));
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
    return;
  }
  if (e.shiftKey && statusStore.cur()?.area === item.area) {
    const c = statusStore.cur()!;
    const same = order.filter((i) => i.area === item.area);
    const a = same.findIndex((i) => i.change.path === c.change.path);
    const b = same.findIndex((i) => i.change.path === item.change.path);
    const [lo, hi] = a < b ? [a, b] : [b, a];
    statusStore.setPicked(new Set(same.slice(lo, hi + 1).map((i) => keyOf(i.area, i.change.path))));
    return;
  }
  statusStore.setPicked(new Set<string>());
  statusStore.setCur(item);
  setView('changes');
}

export function menuFor(item: Item): MenuEntry[] {
  const sel = statusStore.selection();
  const items = sel.some((i) => i.area === item.area && i.change.path === item.change.path) ? sel : [item];
  const n = items.length > 1 ? ` ${items.length} files` : '';
  const staged = item.area === 'staged';
  if (item.area === 'conflict') {
    const paths = items.filter((i) => i.area === 'conflict').map((i) => i.change.path);
    return [
      { label: `Resolve${n} using ours`, run: () => opStore.take(paths, 'ours') },
      { label: `Resolve${n} using theirs`, run: () => opStore.take(paths, 'theirs') },
      null,
      { label: 'Open file', disabled: item.change.code === 'D', run: () => fileStore.openFile(item.change.path) },
      { label: 'Copy path', run: () => navigator.clipboard.writeText(item.change.path) },
    ];
  }
  return [
    staged
      ? { label: `Unstage${n}`, run: () => statusStore.unstage(items) }
      : { label: `Stage${n}`, run: () => statusStore.stage(items) },
    { label: `Discard${n}…`, danger: true, disabled: staged, run: () => confirmDiscard(items) },
    null,
    { label: 'Open file', disabled: item.change.code === 'D', run: () => fileStore.openFile(item.change.path) },
    { label: 'Copy path', run: () => navigator.clipboard.writeText(item.change.path) },
  ];
}
