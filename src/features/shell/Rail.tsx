import { termStore } from '../../stores/term';
import { setUi, setView, toggleSidebar, ui } from '../../stores/ui';
import { IconButton } from '../../ui/Button';
import css from './shell.module.css';

/** Always-visible icon rail. First button shows/hides the full sidebar. */
export function Rail() {
  const openSidebar = () => setUi('sidebar', true);
  return (
    <nav class={css.rail} aria-label="Panels">
      <IconButton
        icon="sidebar"
        label={ui.sidebar ? 'Hide sidebar' : 'Show sidebar'}
        title={`${ui.sidebar ? 'Hide' : 'Show'} sidebar (Ctrl+B)`}
        active={ui.sidebar}
        onClick={toggleSidebar}
      />
      <div class={css.sep} />
      <IconButton icon="branch" label="Branches" onClick={openSidebar} />
      <IconButton icon="files" label="Files" onClick={openSidebar} />
      <IconButton icon="changes" label="Changes" active={ui.view === 'changes'} onClick={() => setView('changes')} />
      <IconButton icon="history" label="History" active={ui.view === 'history'} onClick={() => setView('history')} />
      <div class={css.spacer} />
      <IconButton icon="terminal" label="Terminal" title="Terminal (Ctrl+`)" active={ui.term} onClick={termStore.toggle} />
    </nav>
  );
}
