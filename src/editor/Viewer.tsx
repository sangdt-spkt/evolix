import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { createEffect, on, onCleanup, onMount } from 'solid-js';
import { loadLang } from './lang';
import { editorTheme } from './theme';

interface Props {
  path: string;
  text: string;
  /** Big file: skip syntax highlighting to stay fast. */
  plain: boolean;
}

/** Read-only code view. One EditorView per mount; doc and language swap in place. */
export function Viewer(props: Props) {
  let host!: HTMLDivElement;
  let view: EditorView | undefined;
  const lang = new Compartment();

  onMount(() => {
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: props.text,
        extensions: [
          EditorState.readOnly.of(true),
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightSpecialChars(),
          drawSelection(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          search({ top: true }),
          keymap.of(searchKeymap),
          editorTheme,
          lang.of([]),
        ],
      }),
    });
  });

  onCleanup(() => view?.destroy());

  // New file: replace the doc, scroll to top, then load its language.
  createEffect(
    on(
      () => [props.path, props.text, props.plain] as const,
      async ([path, text, plain]) => {
        if (!view) return;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          effects: [lang.reconfigure([]), EditorView.scrollIntoView(0)],
        });
        if (plain) return;
        const ext = await loadLang(path);
        // Ignore if another file was opened while loading.
        if (ext && view && props.path === path) view.dispatch({ effects: lang.reconfigure(ext) });
      },
    ),
  );

  return <div ref={host} style={{ height: '100%', overflow: 'hidden' }} />;
}
