import type { ITheme } from '@xterm/xterm';

const NAMES = [
  'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite',
] as const;

/** xterm theme from the current design tokens (call again after a theme switch). */
export function readTheme(): ITheme {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const theme: ITheme = {
    background: v('--term-bg'),
    foreground: v('--text'),
    cursor: v('--accent'),
    cursorAccent: v('--term-bg'),
    selectionBackground: v('--accent-ring'),
  };
  NAMES.forEach((n, i) => (theme[n] = v(`--ansi-${i}`)));
  return theme;
}

/** First family of the code font token, for xterm's measurement. */
export const codeFont = () => getComputedStyle(document.documentElement).getPropertyValue('--font-code').trim();
