import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { createEffect, on, onCleanup, onMount } from 'solid-js';
import { termClose, termOpen, termResize, termWrite } from '../../ipc/term';
import { termStore, type TermTab } from '../../stores/term';
import { notify, notifyError } from '../../stores/toast';
import { ui } from '../../stores/ui';
import { openMenu } from '../../ui/Menu';
import { codeFont, readTheme } from './theme';
import css from './terminal.module.css';

const isMac = navigator.platform.toLowerCase().includes('mac');

/** One xterm bound to one PTY. Stays mounted while its tab exists. */
export function TermView(props: { tab: TermTab; active: boolean }) {
  let el!: HTMLDivElement;
  let pty: number | undefined;
  let gone = false;
  const key = props.tab.key;

  const term = new Terminal({
    fontFamily: codeFont(),
    fontSize: ui.termFs,
    lineHeight: 1.15,
    cursorBlink: true,
    scrollback: 10_000,
    macOptionIsMeta: true,
    theme: readTheme(),
  });
  const fit = new FitAddon();
  term.loadAddon(fit);

  /** Fit to the box; skipped while hidden (zero size). */
  function refit() {
    if (!el.clientWidth || !el.clientHeight) return;
    fit.fit();
  }

  // Clipboard goes through Rust (Tauri plugin): the webview's async clipboard
  // API took 1-2 s per paste on WebKitGTK (now ~10-30 ms).
  async function copy() {
    const text = term.getSelection();
    if (!text) return;
    await writeText(text).catch(notifyError);
  }

  async function paste() {
    const text = await readText().catch(() => null);
    if (text) term.paste(text);
    else if (text === null) notify('Clipboard is empty or not text.');
  }

  // App shortcuts the terminal must not swallow; copy / paste on Linux & Windows.
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.code === 'Backquote' || (e.shiftKey && e.code === 'KeyP'))) return false;
    if (!isMac && e.ctrlKey && e.shiftKey && e.code === 'KeyC') {
      e.preventDefault();
      void copy();
      return false;
    }
    if (!isMac && e.ctrlKey && e.shiftKey && e.code === 'KeyV') {
      e.preventDefault();
      void paste();
      return false;
    }
    return true;
  });

  term.onData((d) => pty !== undefined && void termWrite(pty, d).catch(() => {}));
  term.onResize(({ cols, rows }) => pty !== undefined && void termResize(pty, cols, rows).catch(() => {}));
  term.onTitleChange((t) => termStore.setTitle(key, t));

  onMount(async () => {
    term.open(el);
    try {
      const gl = new WebglAddon();
      gl.onContextLoss(() => gl.dispose()); // falls back to the DOM renderer
      term.loadAddon(gl);
    } catch {
      // No WebGL: DOM renderer.
    }
    // Measure with the real font, not a fallback.
    await document.fonts.load(`${ui.termFs}px ${codeFont()}`).catch(() => {});
    refit();

    const ro = new ResizeObserver(() => requestAnimationFrame(refit));
    ro.observe(el);
    onCleanup(() => ro.disconnect());

    try {
      const id = await termOpen(
        props.tab.repoId,
        ui.termShell.trim() || null,
        term.cols,
        term.rows,
        (b) => term.write(b),
        (code) => {
          pty = undefined;
          termStore.setExit(key, code);
          const how = code === null ? '' : ` with code ${code}`;
          term.write(`\r\n\x1b[2m[process exited${how}]\x1b[0m\r\n`);
        },
      );
      if (gone) void termClose(id);
      else pty = id;
    } catch (e) {
      term.write(`\x1b[31mCannot start a shell: ${String((e as { msg?: string }).msg ?? e)}\x1b[0m\r\n`);
      termStore.setExit(key, null);
    }
  });

  onCleanup(() => {
    gone = true;
    if (pty !== undefined) void termClose(pty);
    term.dispose();
  });

  // Focus the tab that becomes active, and when the panel is shown.
  createEffect(
    on(
      () => props.active && ui.term,
      (show) => {
        if (!show) return;
        requestAnimationFrame(() => {
          refit();
          term.focus();
        });
      },
    ),
  );

  // Font size from settings.
  createEffect(
    on(
      () => ui.termFs,
      (px) => {
        term.options.fontSize = px;
        refit();
      },
      { defer: true },
    ),
  );

  // Follow the app theme.
  createEffect(on(() => ui.theme, () => requestAnimationFrame(() => (term.options.theme = readTheme())), { defer: true }));

  const menu = (e: MouseEvent) =>
    openMenu(e, [
      { label: 'Copy', disabled: !term.hasSelection(), run: () => void copy() },
      { label: 'Paste', run: () => void paste() },
      { label: 'Select all', run: () => term.selectAll() },
      null,
      { label: 'Clear', run: () => term.clear() },
      { label: 'Kill terminal', danger: true, run: () => termStore.close(key) },
    ]);

  return <div ref={el} class={css.view} classList={{ [css.off]: !props.active }} onContextMenu={menu} />;
}
