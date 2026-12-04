import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

// Colors come from CSS variables, so one theme serves dark and light.

const chrome = EditorView.theme({
  '&': {
    height: '100%',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontSize: 'var(--code-fs)',
  },
  '.cm-scroller': {
    fontFamily: 'var(--font-code)',
    lineHeight: 'var(--code-lh)',
  },
  '.cm-content': { userSelect: 'text', caretColor: 'var(--accent)' },
  '.cm-gutters': {
    background: 'var(--bg)',
    color: 'var(--faint)',
    border: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 12px 0 16px' },
  '.cm-activeLine': { background: 'var(--surface-sunk)' },
  '.cm-activeLineGutter': { background: 'var(--surface-sunk)', color: 'var(--text-2)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    background: 'var(--accent-soft) !important',
  },
  '.cm-searchMatch': { background: 'rgba(240, 169, 75, 0.25)' },
  '.cm-searchMatch-selected': { background: 'rgba(240, 169, 75, 0.5)' },
  '.cm-panels': { background: 'var(--surface)', color: 'var(--text)' },
  '.cm-panels-top': { borderBottom: '1px solid var(--border)' },
  '.cm-textfield': {
    background: 'var(--bg)',
    border: '1px solid var(--border)',
    borderRadius: '4px',
    color: 'var(--text)',
  },
  '.cm-button': {
    backgroundImage: 'none',
    background: 'var(--surface-2)',
    border: '1px solid var(--border)',
    borderRadius: '4px',
    color: 'var(--text)',
  },
});

const syntax = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword], color: 'var(--syn-kw)' },
  { tag: [t.string, t.special(t.string), t.regexp, t.character], color: 'var(--syn-str)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--syn-num)' },
  { tag: [t.typeName, t.className, t.namespace], color: 'var(--syn-type)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--syn-fn)' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--syn-com)', fontStyle: 'italic' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--syn-prop)' },
  { tag: [t.operator, t.punctuation, t.separator], color: 'var(--syn-op)' },
  { tag: [t.tagName, t.heading], color: 'var(--syn-tag)' },
  { tag: [t.meta, t.annotation, t.processingInstruction], color: 'var(--syn-meta)' },
  { tag: t.heading, fontWeight: '600' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: '600' },
  { tag: t.link, textDecoration: 'underline' },
  { tag: t.invalid, color: 'var(--del)' },
]);

export const editorTheme = [chrome, syntaxHighlighting(syntax)];
