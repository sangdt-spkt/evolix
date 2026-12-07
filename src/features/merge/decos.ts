import { Facet, StateEffect, StateField, type EditorState, type Extension, type Range, type Text } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import type { Chunk } from '../../ipc/types';
import {
  apply,
  editResolves,
  isOpen,
  newRegions,
  posOf,
  regions,
  sources,
  undoPick,
  type Pick,
  type Region,
  type SideName,
  type Sources,
  type St,
} from './regions';

/** A small button that keeps the editor's focus. */
function button(text: string, cls: string, run: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.className = cls;
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = run;
  return b;
}

function bar(cls: string, label: string) {
  const el = document.createElement('div');
  el.className = `cm-m-bar ${cls}`;
  const span = document.createElement('span');
  span.textContent = label;
  el.append(span);
  return el;
}

/** Result pane: the header of a conflict, with whole-conflict choices. */
class ConflictBar extends WidgetType {
  constructor(
    readonly id: number,
    readonly n: number,
    readonly done: boolean,
  ) {
    super();
  }
  eq(o: ConflictBar) {
    return o.id === this.id && o.n === this.n && o.done === this.done;
  }
  toDOM(view: EditorView) {
    const el = bar(this.done ? 'cm-m-barDone' : '', this.done ? `✓ Conflict ${this.n}` : `Conflict ${this.n}`);
    const add = (text: string, how: Pick, cls: string) => el.append(button(text, cls, () => apply(view, this.id, how)));
    add('Use ours', 'ours', 'cm-m-btnOurs');
    add('Use theirs', 'theirs', 'cm-m-btnTheirs');
    add('Both', 'both', '');
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

/** Thin marker where one side has lines the other lacks. */
class Gap extends WidgetType {
  constructor(readonly cls: string) {
    super();
  }
  eq(o: Gap) {
    return o.cls === this.cls;
  }
  toDOM() {
    const el = document.createElement('div');
    el.className = `cm-m-gap ${this.cls}`;
    return el;
  }
}

/** Line decorations for `[from, to)`, or a gap marker when empty. */
function mark(out: Range<Decoration>[], doc: Text, from: number, to: number, cls: string) {
  if (to <= from) {
    out.push(Decoration.widget({ widget: new Gap(cls), block: true, side: -1 }).range(doc.lineAt(from).from));
    return;
  }
  const deco = Decoration.line({ class: cls });
  for (let n = doc.lineAt(from).number, last = doc.lineAt(to - 1).number; n <= last; n++) {
    out.push(deco.range(doc.line(n).from));
  }
}

/** Result highlight: what the region holds now. Null when back to base. */
function resultClass(r: Region) {
  if (r.kind === 'conflict') return isOpen(r) ? 'cm-m-conflict' : 'cm-m-done';
  const o = r.ours === 'used';
  const t = r.theirs === 'used';
  if (r.kind === 'both') return o || t ? 'cm-m-both' : null;
  return o ? 'cm-m-ours' : t ? 'cm-m-theirs' : null;
}

function buildResult(state: EditorState): DecorationSet {
  const out: Range<Decoration>[] = [];
  const doc = state.doc;
  let n = 0;
  for (const r of state.field(regions)) {
    if (r.kind === 'conflict') {
      n++;
      const w = Decoration.widget({ widget: new ConflictBar(r.id, n, !isOpen(r)), block: true, side: -2 });
      out.push(w.range(doc.lineAt(r.from).from));
      if (r.to > r.from) mark(out, doc, r.from, r.to, resultClass(r)!);
      continue;
    }
    const cls = resultClass(r);
    if (cls) mark(out, doc, r.from, r.to, cls);
  }
  return Decoration.set(out, true);
}

const resultDecos = StateField.define<DecorationSet>({
  create: buildResult,
  update: (d, tr) => (tr.docChanged || tr.startState.field(regions) !== tr.state.field(regions) ? buildResult(tr.state) : d),
  provide: (f) => EditorView.decorations.from(f),
});

/** Extensions for the result editor. `doc` is its initial text. */
export function resultExt(doc: Text, chunks: Chunk[], src: Sources): Extension {
  const init = newRegions(doc, chunks);
  return [sources.of(src), regions.init(() => init), editResolves, undoPick, resultDecos];
}

// ── Side panes ─────────────────────────────────────────────────────────────

interface SideConf {
  side: SideName;
  /** Accept or remove this side of region `id` in the result. */
  set: (id: number, st: 'used' | 'dropped') => void;
}

const sideConf = Facet.define<SideConf, SideConf | null>({ combine: (v) => v[0] ?? null });
const syncEffect = StateEffect.define<Region[]>();

/** The result's regions, mirrored into a side editor. */
const mirror = StateField.define<Region[]>({
  create: () => [],
  update: (v, tr) => tr.effects.reduce((acc, e) => (e.is(syncEffect) ? e.value : acc), v),
});

/** Push the result's region states into a side editor. */
export const syncSide = (view: EditorView, list: Region[]) => view.dispatch({ effects: syncEffect.of(list) });

/** Side pane: Accept / Remove one side of a change. */
class SideBar extends WidgetType {
  constructor(
    readonly id: number,
    readonly st: St,
    readonly conflict: boolean,
  ) {
    super();
  }
  eq(o: SideBar) {
    return o.id === this.id && o.st === this.st && o.conflict === this.conflict;
  }
  toDOM(view: EditorView) {
    const conf = view.state.facet(sideConf);
    const side = conf?.side ?? 'ours';
    const what = this.conflict ? 'Conflict' : 'Change';
    const label = { open: what, used: `✓ ${what} accepted`, dropped: `${what} removed`, none: '' }[this.st];
    const el = bar(`cm-m-sideBar cm-m-side-${this.st}`, label);
    const accept = side === 'ours' ? 'Accept →' : '← Accept';
    const cls = side === 'ours' ? 'cm-m-btnOurs' : 'cm-m-btnTheirs';
    if (this.st !== 'used') el.append(button(accept, cls, () => conf?.set(this.id, 'used')));
    if (this.st !== 'dropped') el.append(button('Remove', '', () => conf?.set(this.id, 'dropped')));
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

function buildSide(state: EditorState): DecorationSet {
  const side = state.facet(sideConf)?.side;
  if (!side) return Decoration.none;
  const out: Range<Decoration>[] = [];
  const doc = state.doc;
  for (const r of state.field(mirror)) {
    const st = r[side];
    if (st === 'none') continue;
    const [a, b] = r.chunk[side];
    const from = posOf(doc, a);
    const conflict = r.kind === 'conflict';
    const w = Decoration.widget({ widget: new SideBar(r.id, st, conflict), block: true, side: -2 });
    out.push(w.range(doc.lineAt(from).from));
    const cls = `cm-m-${side}${conflict ? 'C' : ''}${st === 'dropped' ? ' cm-m-off' : ''}`;
    mark(out, doc, from, posOf(doc, b), cls);
  }
  return Decoration.set(out, true);
}

const sideDecos = StateField.define<DecorationSet>({
  create: buildSide,
  update: (d, tr) => (tr.startState.field(mirror) !== tr.state.field(mirror) ? buildSide(tr.state) : d),
  provide: (f) => EditorView.decorations.from(f),
});

/** Extensions for a side editor; fill it with `syncSide`. */
export function sideExt(conf: SideConf): Extension {
  return [sideConf.of(conf), mirror, sideDecos];
}
