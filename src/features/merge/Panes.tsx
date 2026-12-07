import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, Text, type Extension } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { createSignal, onCleanup, onMount } from 'solid-js';
import { loadLang } from '../../editor/lang';
import { editorTheme } from '../../editor/theme';
import type { Merge3 } from '../../ipc/types';
import { opStore } from '../../stores/op';
import { Button, IconButton } from '../../ui/Button';
import { confirm } from '../../ui/Dialog';
import { PathLabel } from '../diff/PathLabel';
import diffCss from '../diff/diff.module.css';
import shell from '../shell/shell.module.css';
import { resultExt, sideExt, syncSide } from './decos';
import { insertExt } from './insert';
import { jump, openCount, picked, regions, setSide, touched, type SideName } from './regions';
import { linkScroll } from './sync';
import css from './merge.module.css';

/** Above this many chars per pane, skip syntax highlighting. */
const PLAIN_CHARS = 2_000_000;

/** Unsaved results, kept while the user looks at other files. `sig` drops a
 * draft when the same path conflicts again with other content. */
const drafts = new Map<string, { state: EditorState; sig: string }>();

/** Ours | Result (editable) | Theirs, scroll-linked. */
export function Panes(props: { m: Merge3; repoId: number }) {
  let oursEl!: HTMLDivElement;
  let resultEl!: HTMLDivElement;
  let theirsEl!: HTMLDivElement;
  let ours: EditorView | undefined;
  let result: EditorView | undefined;
  let theirs: EditorView | undefined;
  let saved = false;

  const m = props.m;
  const key = `${props.repoId}\n${m.path}`;
  const sep = m.crlf ? '\r\n' : '\n';
  const toText = (s: string) => Text.of(s.split(sep));
  const sig = `${m.ours}\0${m.theirs}`;
  const baseDoc = toText(m.base ?? '');
  const oursDoc = toText(m.ours ?? '');
  const theirsDoc = toText(m.theirs ?? '');

  const [open, setOpen] = createSignal(0);
  const lang = new Compartment();
  const hook = new Compartment();
  const op = opStore.op;

  const common = (): Extension[] => [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    drawSelection(),
    EditorState.lineSeparator.of(sep),
    search({ top: true }),
    editorTheme,
    lang.of([]),
  ];

  const side = (doc: Text, which: SideName) =>
    EditorState.create({
      doc,
      extensions: [
        ...common(),
        EditorState.readOnly.of(true),
        keymap.of(searchKeymap),
        sideExt({ side: which, set: (id, st) => result && setSide(result, id, which, st) }),
        insertExt(which, () => result),
      ],
    });

  /** Mirror the result's accept / remove states into both side panes. */
  function syncSides(s: EditorState) {
    const list = s.field(regions);
    for (const v of [ours, theirs]) if (v) syncSide(v, list);
  }

  const listener = () =>
    EditorView.updateListener.of((u) => {
      setOpen(openCount(u.state));
      if (picked(u.transactions)) syncSides(u.state);
    });

  function fresh() {
    const doc = toText(m.result);
    return EditorState.create({
      doc,
      extensions: [
        ...common(),
        history(),
        highlightActiveLine(),
        keymap.of([
          { key: 'Alt-ArrowDown', run: (v) => jump(v, 1) },
          { key: 'Alt-ArrowUp', run: (v) => jump(v, -1) },
          {
            key: 'Mod-s',
            run: () => {
              void markResolved();
              return true;
            },
          },
          ...searchKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        resultExt(doc, m.chunks, { base: baseDoc, ours: oursDoc, theirs: theirsDoc, sep }),
        hook.of(listener()),
      ],
    });
  }

  /** A draft's update listener still points at the old mount: swap it. */
  function restore(s: EditorState) {
    return s.update({ effects: hook.reconfigure(listener()) }).state;
  }

  onMount(() => {
    ours = new EditorView({ parent: oursEl, state: side(oursDoc, 'ours') });
    theirs = new EditorView({ parent: theirsEl, state: side(theirsDoc, 'theirs') });
    const draft = drafts.get(key);
    const reuse = draft?.sig === sig;
    result = new EditorView({ parent: resultEl, state: reuse ? restore(draft.state) : fresh() });
    setOpen(openCount(result.state));
    syncSides(result.state);
    const unlink = linkScroll(ours, result, theirs);
    onCleanup(unlink);

    // Land on the first open conflict.
    requestAnimationFrame(() => result && jump(result, 1));

    const big = [m.ours, m.theirs, m.result].some((s) => (s?.length ?? 0) > PLAIN_CHARS);
    if (!big) {
      void loadLang(m.path).then((ext) => {
        if (!ext) return;
        for (const v of [ours, result, theirs]) v?.dispatch({ effects: lang.reconfigure(ext) });
      });
    }
  });

  onCleanup(() => {
    if (result && !saved) {
      const s = result.state;
      if (s.field(regions).some(touched) || s.sliceDoc() !== m.result) drafts.set(key, { state: s, sig });
      else drafts.delete(key);
    }
    for (const v of [ours, result, theirs]) v?.destroy();
  });

  async function reset() {
    if (!result) return;
    const ok = await confirm({ title: 'Reset the result?', msg: 'Your edits to this file are lost.', ok: 'Reset', danger: true });
    if (!ok) return;
    drafts.delete(key);
    result.setState(fresh());
    setOpen(openCount(result.state));
    syncSides(result.state);
    jump(result, 1);
  }

  async function markResolved() {
    if (!result || opStore.busy()) return;
    const n = openCount(result.state);
    if (n > 0) {
      const ok = await confirm({
        title: `${n} conflict${n > 1 ? 's' : ''} still open`,
        msg: 'Open conflicts keep the base text. Mark the file resolved anyway?',
        ok: 'Mark resolved',
      });
      if (!ok) return;
    }
    const text = result.state.sliceDoc();
    saved = true;
    if (await opStore.save(m.path, text)) drafts.delete(key);
    else saved = false;
  }

  return (
    <>
      <div class={diffCss.head}>
        <PathLabel path={m.path} />
        <span class={open() ? css.left : css.ok}>{open() ? `${open()} conflict${open() > 1 ? 's' : ''} open` : 'All conflicts handled'}</span>
        <span class={shell.spacer} />
        <IconButton icon="up" label="Previous conflict (Alt+↑)" disabled={!open()} onClick={() => result && jump(result, -1)} />
        <IconButton icon="down" label="Next conflict (Alt+↓)" disabled={!open()} onClick={() => result && jump(result, 1)} />
        <Button kind="ghost" onClick={() => void reset()}>
          Reset
        </Button>
        <Button kind="primary" icon="check" title="Save and stage (Ctrl+S)" onClick={() => void markResolved()}>
          Mark resolved
        </Button>
      </div>
      <div class={css.panes}>
        <div class={css.pane}>
          <div class={`${css.label} ${css.ours}`} title="Your side: the current branch (for a rebase, the branch you rebase onto)">
            Ours · {op()?.ours ?? 'HEAD'}
          </div>
          <div ref={oursEl} class={css.ed} />
        </div>
        <div class={`${css.pane} ${css.mid}`}>
          <div class={css.label} title="Editable: type here to adjust the merge">Result · editable</div>
          <div ref={resultEl} class={css.ed} />
        </div>
        <div class={css.pane}>
          <div class={`${css.label} ${css.theirs}`} title="Incoming side: the merged branch or the commit being applied">
            Theirs · {op()?.theirs ?? 'incoming'}
          </div>
          <div ref={theirsEl} class={css.ed} />
        </div>
      </div>
    </>
  );
}
