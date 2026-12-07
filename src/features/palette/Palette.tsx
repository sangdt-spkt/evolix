import { createEffect, createMemo, createSignal, For, on, onMount, Show } from 'solid-js';
import { filesFind } from '../../ipc/find';
import type { FileHit } from '../../ipc/types';
import { commands, keyLabel } from '../../stores/commands';
import { fileStore } from '../../stores/files';
import { paletteStore, type PaletteMode } from '../../stores/palette';
import { repoStore } from '../../stores/repo';
import { notifyError } from '../../stores/toast';
import { fuzzy, runs } from './fuzzy';
import css from './palette.module.css';

const FILE_LIMIT = 100;

interface Row {
  key: string;
  label: string;
  labelHits: number[];
  detail?: string;
  detailHits?: number[];
  hint?: string;
  run: () => void;
}

/** Ctrl+Shift+P commands, Ctrl+P files (type `>` to switch to commands), and pickers. */
export function Palette() {
  return (
    <Show when={paletteStore.mode()} keyed>
      {(mode) => <Box mode={mode} />}
    </Show>
  );
}

function fileRow(h: FileHit): Row {
  const cut = h.path.lastIndexOf('/') + 1;
  return {
    key: h.path,
    label: h.path.slice(cut),
    labelHits: h.hits.filter((i) => i >= cut).map((i) => i - cut),
    detail: h.path.slice(0, Math.max(0, cut - 1)),
    detailHits: h.hits.filter((i) => i < cut - 1),
    run: () => void fileStore.openFile(h.path),
  };
}

function Box(props: { mode: PaletteMode }) {
  let input!: HTMLInputElement;
  let list!: HTMLDivElement;
  const [query, setQuery] = createSignal('');
  const [sel, setSel] = createSignal(0);
  const [files, setFiles] = createSignal<Row[]>([]);

  const kind = () => (props.mode.kind === 'file' && query().startsWith('>') ? 'cmd' : props.mode.kind);
  const text = () => (kind() === 'cmd' && props.mode.kind === 'file' ? query().slice(1) : query());

  const placeholder = () => {
    if (props.mode.kind === 'pick') return props.mode.placeholder;
    if (kind() === 'cmd') return 'Type a command…';
    return 'Go to file… (type > for commands)';
  };

  /** Fuzzy-filter small lists in place, best first. */
  function filter<T>(items: T[], label: (t: T) => string, toRow: (t: T, hits: number[]) => Row): Row[] {
    const q = text();
    const scored: { row: Row; score: number }[] = [];
    for (const it of items) {
      const m = fuzzy(label(it), q);
      if (m) scored.push({ row: toRow(it, m.hits), score: m.score });
    }
    if (q.trim()) scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.row);
  }

  const rows = createMemo<Row[]>(() => {
    const m = props.mode;
    if (kind() === 'cmd') {
      return filter(
        commands(),
        (c) => c.title,
        (c, hits) => ({ key: c.id, label: c.title, labelHits: hits, hint: c.key && keyLabel(c.key), run: c.run }),
      );
    }
    if (m.kind === 'pick') {
      return filter(
        m.items,
        (i) => i.label,
        (i, hits) => ({ key: i.label, label: i.label, labelHits: hits, detail: i.detail, run: i.run }),
      );
    }
    return files();
  });

  // File search in Rust, newest query wins. The first call re-lists the repo.
  let seq = 0;
  let fresh = true;
  createEffect(
    on([kind, text], ([k, q]) => {
      if (k !== 'file') return;
      const id = repoStore.id();
      if (id === undefined) return;
      const my = ++seq;
      filesFind(id, q, FILE_LIMIT, fresh)
        .then((hits) => my === seq && setFiles(hits.map(fileRow)))
        .catch(notifyError);
      fresh = false;
    }),
  );

  createEffect(on(rows, () => setSel(0)));

  onMount(() => input.focus());

  function run(row: Row | undefined) {
    if (!row) return;
    paletteStore.close();
    row.run();
  }

  function move(d: number) {
    const n = rows().length;
    if (!n) return;
    setSel((i) => (i + d + n) % n);
    list.querySelector(`[data-i="${sel()}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(-1);
    else if (e.key === 'PageDown') move(10);
    else if (e.key === 'PageUp') move(-10);
    else if (e.key === 'Enter') run(rows()[sel()]);
    else if (e.key === 'Escape') paletteStore.close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  const Marked = (p: { s: string; hits: number[]; class?: string }) => (
    <span class={p.class}>
      <For each={runs(p.s, p.hits)}>{(r) => (r.hit ? <b>{r.s}</b> : r.s)}</For>
    </span>
  );

  return (
    <div class={css.backdrop} onMouseDown={(e) => e.target === e.currentTarget && paletteStore.close()}>
      <div class={css.box} role="dialog" aria-label="Command palette">
        <input
          ref={input}
          class={css.input}
          value={query()}
          placeholder={placeholder()}
          spellcheck={false}
          onInput={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={onKey}
          onBlur={() => queueMicrotask(() => document.activeElement !== input && paletteStore.close())}
        />
        <div ref={list} class={css.list} role="listbox">
          <For each={rows()} fallback={<div class={css.empty}>No matches</div>}>
            {(row, i) => (
              <div
                class={css.row}
                role="option"
                data-i={i()}
                aria-selected={sel() === i()}
                onMouseMove={() => setSel(i())}
                onMouseDown={(e) => {
                  e.preventDefault();
                  run(row);
                }}
              >
                <Marked s={row.label} hits={row.labelHits} class={css.label} />
                <Show when={row.detail}>
                  <Marked s={row.detail!} hits={row.detailHits ?? []} class={css.detail} />
                </Show>
                <Show when={row.hint}>
                  <kbd class={css.hint}>{row.hint}</kbd>
                </Show>
              </div>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}
