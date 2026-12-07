import { lazy, Suspense } from 'solid-js';

// xterm.js is ~300 KB: load it on first use.
const TermPanel = lazy(() => import('../terminal/TermPanel'));

/** Terminal panel, mounted once the terminal is first opened. */
export function BottomPanel() {
  return (
    <Suspense>
      <TermPanel />
    </Suspense>
  );
}
