import { For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { keyLabel } from '../../stores/commands';
import { paletteStore } from '../../stores/palette';
import { setSettingsOpen, settingsOpen, setUi, ui } from '../../stores/ui';
import { updateStore } from '../../stores/update';
import { Button } from '../../ui/Button';
import css from './settings.module.css';

const CODE_SIZES = [11, 12, 12.5, 13, 14, 15, 16];
const TERM_SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20];
const DEFAULT_SHELL = navigator.userAgent.includes('Windows') ? 'powershell.exe -NoLogo' : '$SHELL (login shell)';

/** Settings dialog (Ctrl+,). Every change applies at once and is saved. */
export function Settings() {
  return (
    <Show when={settingsOpen()}>
      <Box />
    </Show>
  );
}

function Seg<T extends string | boolean>(props: { value: T; options: [T, string][]; set: (v: T) => void; label: string }) {
  return (
    <div class={css.seg} role="radiogroup" aria-label={props.label}>
      <For each={props.options}>
        {([v, text]) => (
          <button type="button" role="radio" aria-checked={props.value === v} onClick={() => props.set(v)}>
            {text}
          </button>
        )}
      </For>
    </div>
  );
}

function Field(props: { label: string; hint?: string; children: JSX.Element }) {
  return (
    <div class={css.field}>
      <div>
        <div class={css.label}>{props.label}</div>
        <Show when={props.hint}>
          <div class={css.hint}>{props.hint}</div>
        </Show>
      </div>
      {props.children}
    </div>
  );
}

function Box() {
  const close = () => setSettingsOpen(false);
  onMount(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', esc);
    onCleanup(() => window.removeEventListener('keydown', esc));
  });

  return (
    <div class={css.backdrop} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div class={css.box} role="dialog" aria-label="Settings">
        <header class={css.head}>
          <h2>Settings</h2>
          <Button kind="ghost" onClick={close}>
            Done
          </Button>
        </header>
        <div class={css.body}>
          <h3>Appearance</h3>
          <Field label="Theme">
            <Seg label="Theme" value={ui.theme} options={[['dark', 'Dark'], ['light', 'Light']]} set={(v) => setUi('theme', v)} />
          </Field>
          <Field label="Code font size" hint="Diff, file view and conflict resolver">
            <select class={css.select} value={ui.codeFs} onChange={(e) => setUi('codeFs', Number(e.currentTarget.value))}>
              <For each={CODE_SIZES}>{(px) => <option value={px}>{px}px</option>}</For>
            </select>
          </Field>

          <h3>Diff</h3>
          <Field label="Layout">
            <Seg label="Diff layout" value={ui.diffMode} options={[['unified', 'Unified'], ['split', 'Split']]} set={(v) => setUi('diffMode', v)} />
          </Field>
          <Field label="Ignore whitespace">
            <input type="checkbox" class={css.check} checked={ui.diffWs} onChange={(e) => setUi('diffWs', e.currentTarget.checked)} />
          </Field>
          <Field label="Show whole file" hint="Instead of 3 lines of context">
            <input type="checkbox" class={css.check} checked={ui.diffFull} onChange={(e) => setUi('diffFull', e.currentTarget.checked)} />
          </Field>

          <h3>Git</h3>
          <Field label="Pull">
            <Seg label="Pull mode" value={ui.pullRebase} options={[[false, 'Merge'], [true, 'Rebase']]} set={(v) => setUi('pullRebase', v)} />
          </Field>

          <h3>Terminal</h3>
          <Field label="Font size">
            <select class={css.select} value={ui.termFs} onChange={(e) => setUi('termFs', Number(e.currentTarget.value))}>
              <For each={TERM_SIZES}>{(px) => <option value={px}>{px}px</option>}</For>
            </select>
          </Field>
          <Field label="Shell" hint="Program and arguments. Applies to new terminals.">
            <input
              class={css.text}
              value={ui.termShell}
              placeholder={DEFAULT_SHELL}
              spellcheck={false}
              onChange={(e) => setUi('termShell', e.currentTarget.value.trim())}
            />
          </Field>

          <h3>Updates</h3>
          <Field label={`Evolix ${updateStore.version()}`} hint="New versions come from GitHub Releases.">
            <Button
              kind="ghost"
              disabled={updateStore.phase() !== 'idle'}
              onClick={() => void updateStore.checkNow(true)}
            >
              {updateStore.phase() === 'checking'
                ? 'Checking…'
                : updateStore.phase() === 'downloading'
                  ? `Downloading${updateStore.pct() === null ? '…' : ` ${updateStore.pct()}%`}`
                  : 'Check for updates'}
            </Button>
          </Field>
          <Field label="Check at startup">
            <Seg label="Check at startup" value={ui.autoUpdate} options={[[true, 'On'], [false, 'Off']]} set={(v) => setUi('autoUpdate', v)} />
          </Field>
        </div>
        <footer class={css.foot}>
          <button
            type="button"
            class={css.link}
            onClick={() => {
              close();
              paletteStore.commands();
            }}
          >
            All commands and shortcuts ({keyLabel('Mod+Shift+P')})
          </button>
        </footer>
      </div>
    </div>
  );
}
