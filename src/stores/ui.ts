import { createRoot, createSignal } from 'solid-js';
import { persisted } from './persist';

export type View = 'changes' | 'file' | 'history';
export type Theme = 'dark' | 'light';

export const sizes = {
  sidebar: { min: 180, max: 480 },
  changes: { min: 220, max: 560 },
  term: { min: 100, max: 600 },
  branches: { min: 80, max: 800 },
  log: { min: 120, max: 1200 },
  detail: { min: 240, max: 640 },
} as const;

const clamp = (v: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, v));

/** Layout + preferences. Persisted across launches. */
export const [ui, setUi] = createRoot(() =>
  persisted('evolix.ui', {
    sidebar: false, // full sidebar hidden by default; rail is always visible
    sidebarW: 260,
    branchesH: 240, // height of the Branches section in the sidebar
    changesW: 300,
    changesMode: 'list' as 'list' | 'tree',
    diffMode: 'unified' as 'unified' | 'split',
    diffWs: false, // ignore whitespace
    diffFull: false, // whole file instead of 3 context lines
    logAll: true, // history shows all branches, not only HEAD
    logH: 320, // height of the commit list in History
    detailW: 340, // commit details column in History
    pullRebase: false,
    term: false, // terminal panel shown; shells are not restored, so it starts hidden
    termH: 200,
    view: 'changes' as View,
    theme: 'dark' as Theme,
    codeFs: 12.5, // code font size (diff, editor, resolver), px
    termFs: 13, // terminal font size, px
    termShell: '', // custom shell command; empty = system default
    autoUpdate: true, // check GitHub Releases at startup (release builds)
  }),
);

export const toggleSidebar = () => setUi('sidebar', (v) => !v);
export const setView = (view: View) => setUi('view', view);
const ranges = {
  sidebarW: sizes.sidebar,
  changesW: sizes.changes,
  termH: sizes.term,
  branchesH: sizes.branches,
  logH: sizes.log,
  detailW: sizes.detail,
};

export const resize = (key: keyof typeof ranges, px: number) => {
  const range = ranges[key];
  setUi(key, clamp(px, range));
};
/** Code line height for a font size: keeps the 12.5px → 20px ratio. */
export const codeLineH = () => Math.round(ui.codeFs * 1.6);

/** Settings dialog (not persisted). */
export const [settingsOpen, setSettingsOpen] = createRoot(() => createSignal(false));

export const toggleTheme = () => setUi('theme', (t) => (t === 'dark' ? 'light' : 'dark'));
