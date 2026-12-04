import { For } from 'solid-js';
import type { DiffLine } from '../../ipc/types';
import { segments, type Span } from './highlight';
import css from './diff.module.css';

/** One line of code with syntax spans and changed-word marks. */
export function Code(props: { line: DiffLine; spans: Span[] | undefined }) {
  const segs = () =>
    segments(props.line.text, props.spans, props.line.words, props.line.kind === 'add' ? css.wordAdd : css.wordDel);
  return (
    <span class={css.code}>
      <For each={segs()}>{(s) => (s.cls ? <span class={s.cls}>{s.text}</span> : s.text)}</For>
      {props.line.noEol && <span class={css.noEol} title="No newline at end of file">⏎̸</span>}
    </span>
  );
}
