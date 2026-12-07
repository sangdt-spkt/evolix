import { Show } from 'solid-js';
import { repoStore } from '../../stores/repo';
import { keyLabel } from '../../stores/commands';
import { paletteStore } from '../../stores/palette';
import { setSettingsOpen, setUi, toggleTheme, ui } from '../../stores/ui';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { NetButtons } from './NetButtons';
import { RepoMenu } from './RepoMenu';
import css from './shell.module.css';

export function TitleBar() {
  const head = () => repoStore.repo()?.head;
  const branchText = () => {
    const h = head();
    if (!h) return '';
    return h.detached ? `detached @ ${h.oid ?? '?'}` : (h.branch ?? '');
  };

  return (
    <header class={css.bar}>
      <div class={css.logo}>
        <Icon name="logo" size={18} stroke={2.2} />
        Evolix
      </div>
      <RepoMenu />
      <Show when={head()}>
        <Button icon="branch" title="Show branches" onClick={() => setUi('sidebar', true)}>
          {branchText()}
        </Button>
      </Show>
      <div class={css.spacer} />
      <Show when={repoStore.repo()}>
        <NetButtons />
      </Show>
      <IconButton
        icon="search"
        label={`Go to file (${keyLabel('Mod+P')}) · commands (${keyLabel('Mod+Shift+P')})`}
        onClick={() => (repoStore.repo() ? paletteStore.files() : paletteStore.commands())}
      />
      <IconButton
        icon={ui.theme === 'dark' ? 'sun' : 'moon'}
        label={ui.theme === 'dark' ? 'Light theme' : 'Dark theme'}
        onClick={toggleTheme}
      />
      <IconButton icon="gear" label={`Settings (${keyLabel('Mod+,')})`} onClick={() => setSettingsOpen(true)} />
    </header>
  );
}
