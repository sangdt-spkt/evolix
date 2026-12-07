import { batch, createRoot } from 'solid-js';
import { createStore } from 'solid-js/store';
import { repoStore } from './repo';
import { setUi, ui } from './ui';

/** A terminal tab. The PTY itself is owned by its view (opened on mount, killed on unmount). */
export interface TermTab {
  key: number;
  /** Repo the shell started in, or null for home. */
  repoId: number | null;
  title: string;
  /** Exit code once the shell ended (null: unknown); undefined while running. */
  exit?: number | null;
}

/** Terminal tabs. They outlive the panel being hidden. */
function createTermStore() {
  const [state, set] = createStore({ tabs: [] as TermTab[], active: 0 });
  let next = 0;
  // Shells don't survive a restart: start with the panel hidden.
  setUi('term', false);

  function add() {
    const repo = repoStore.repo();
    const key = ++next;
    set('tabs', (t) => [...t, { key, repoId: repoStore.id() ?? null, title: repo?.name ?? 'shell' }]);
    set('active', key);
    setUi('term', true);
  }

  function close(key: number) {
    batch(() => remove(key));
  }

  function remove(key: number) {
    const i = state.tabs.findIndex((t) => t.key === key);
    if (i < 0) return;
    const rest = state.tabs.filter((t) => t.key !== key);
    set('tabs', rest);
    if (state.active === key) set('active', rest[Math.min(i, rest.length - 1)]?.key ?? 0);
    if (!rest.length) setUi('term', false);
  }

  const find = (key: number) => state.tabs.findIndex((t) => t.key === key);
  const setTitle = (key: number, title: string) => {
    const i = find(key);
    if (i >= 0 && title) set('tabs', i, 'title', title);
  };
  const setExit = (key: number, code: number | null) => {
    const i = find(key);
    if (i >= 0) set('tabs', i, 'exit', code);
  };

  /** Ctrl+`: show (opening a first tab if needed) or hide the panel. */
  function toggle() {
    if (ui.term) return setUi('term', false);
    if (!state.tabs.length) return add();
    setUi('term', true);
  }

  return { state, add, close, setTitle, setExit, setActive: (key: number) => set('active', key), toggle };
}

export const termStore = createRoot(createTermStore);
