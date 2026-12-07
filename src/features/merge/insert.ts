import { StateField, type EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap, showTooltip, type Tooltip } from '@codemirror/view';
import { isMac } from '../../stores/commands';
import type { SideName } from './regions';

/** Whole lines covered by the selection (a selection ending at a line start excludes that line). */
function selectedLines(state: EditorState) {
  const { from, to } = state.selection.main;
  const doc = state.doc;
  const first = doc.lineAt(from);
  let last = doc.lineAt(to);
  if (to === last.from && last.number > first.number) last = doc.line(last.number - 1);
  return { text: doc.sliceString(first.from, last.to, state.lineBreak), count: last.number - first.number + 1 };
}

/** Where lines go in the result: before the cursor's line when the cursor is at its start, else after it. */
function target(result: EditorView) {
  const line = result.state.doc.lineAt(result.state.selection.main.head);
  const before = result.state.selection.main.head === line.from;
  return { line, before };
}

/** Copy the side pane's selected lines into the result at its cursor. */
export function insertLines(side: EditorView, result: EditorView | undefined) {
  if (!result || side.state.selection.main.empty) return false;
  const { text } = selectedLines(side.state);
  const sep = result.state.lineBreak;
  const { line, before } = target(result);
  const insert = before ? text + sep : sep + text;
  const at = before ? line.from : line.to;
  result.dispatch({
    changes: { from: at, insert },
    selection: { anchor: at + insert.length },
    effects: EditorView.scrollIntoView(at, { y: 'nearest' }),
    userEvent: 'input.paste',
  });
  result.focus();
  return true;
}

const KEY = 'Mod-Enter';

/**
 * Side pane: while text is selected, a small button offers to insert those
 * lines into the result (also Ctrl+Enter). Typing into a conflict that way
 * resolves it like any edit.
 */
export function insertExt(side: SideName, result: () => EditorView | undefined): Extension {
  const tip = (state: EditorState): readonly Tooltip[] => {
    const sel = state.selection.main;
    if (sel.empty) return [];
    return [
      {
        pos: sel.head,
        above: sel.head < sel.anchor,
        arrow: false,
        create: (view) => {
          const dom = document.createElement('div');
          dom.className = `cm-m-insert ${side === 'ours' ? 'cm-m-btnOurs' : 'cm-m-btnTheirs'}`;
          const btn = document.createElement('button');
          btn.type = 'button';
          const r = result();
          const { count } = selectedLines(view.state);
          const where = r ? ` at result line ${target(r).line.number}` : '';
          const lines = `${count} line${count > 1 ? 's' : ''}`;
          btn.textContent = side === 'ours' ? `Insert ${lines}${where} →` : `← Insert ${lines}${where}`;
          btn.title = `Copy the selected lines into the result (${isMac ? '⌘' : 'Ctrl+'}Enter). Place the result cursor first.`;
          btn.onmousedown = (e) => e.preventDefault();
          btn.onclick = () => insertLines(view, result());
          dom.append(btn);
          return { dom };
        },
      },
    ];
  };
  const field = StateField.define<readonly Tooltip[]>({
    create: tip,
    update: (t, tr) => (tr.selection || tr.docChanged ? tip(tr.state) : t),
    provide: (f) => showTooltip.computeN([f], (s) => s.field(f)),
  });
  return [field, keymap.of([{ key: KEY, run: (v) => insertLines(v, result()) }])];
}
