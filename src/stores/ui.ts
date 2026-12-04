import { createRoot } from 'solid-js';
import { persisted } from './persist';

export type View = 'changes' | 'file' | 'history';
export type Theme = 'dark' | 'light';

export const sizes = {
  sidebar: { min: 180, max: 480 },
  changes: { min: 220, max: 560 },
  term: { min: 100, max: 600 },
  branches: { min: 80, max: 800 },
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
    term: false,
    termH: 200,
    view: 'changes' as View,
    theme: 'dark' as Theme,
  }),
);

export const toggleSidebar = () => setUi('sidebar', (v) => !v);
export const toggleTerm = () => setUi('term', (v) => !v);
export const setView = (view: View) => setUi('view', view);
const ranges = { sidebarW: sizes.sidebar, changesW: sizes.changes, termH: sizes.term, branchesH: sizes.branches };

export const resize = (key: keyof typeof ranges, px: number) => {
  const range = ranges[key];
  setUi(key, clamp(px, range));
};
export const toggleTheme = () => setUi('theme', (t) => (t === 'dark' ? 'light' : 'dark'));
