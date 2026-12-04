import { Show } from 'solid-js';
import { repoStore } from '../../stores/repo';
import { toggleTheme, ui } from '../../stores/ui';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { RepoMenu } from './RepoMenu';
import css from './shell.module.css';

const SOON = 'Coming in Phase 4';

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
        <Button icon="branch" title="Branches (Phase 1)">
          {branchText()}
        </Button>
      </Show>
      <div class={css.spacer} />
      <Show when={repoStore.repo()}>
        <Button kind="ghost" disabled title={SOON}>Fetch</Button>
        <Button kind="ghost" disabled title={SOON}>Pull</Button>
        <Button kind="primary" disabled title={SOON}>Push</Button>
      </Show>
      <IconButton
        icon={ui.theme === 'dark' ? 'sun' : 'moon'}
        label={ui.theme === 'dark' ? 'Light theme' : 'Dark theme'}
        onClick={toggleTheme}
      />
    </header>
  );
}
