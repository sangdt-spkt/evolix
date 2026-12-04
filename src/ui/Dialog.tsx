import { createRoot, createSignal, onMount, Show } from 'solid-js';
import { Button } from './Button';
import css from './overlay.module.css';

interface Ask {
  title: string;
  msg?: string;
  /** Present = show a text input with this initial value. */
  value?: string;
  /** Optional checkbox, e.g. "Switch to the new branch". */
  check?: { label: string; value: boolean };
  ok: string;
  danger?: boolean;
  done: (res: { ok: boolean; value: string; checked: boolean }) => void;
}

const dlg = createRoot(() => createSignal<Ask | null>(null));

/** Ask for a text value. Resolves to null when cancelled. */
export function prompt(opts: { title: string; value?: string; ok?: string; check?: Ask['check'] }) {
  return new Promise<{ value: string; checked: boolean } | null>((resolve) =>
    dlg[1]({
      title: opts.title,
      value: opts.value ?? '',
      check: opts.check,
      ok: opts.ok ?? 'OK',
      done: (r) => resolve(r.ok && r.value.trim() ? { value: r.value.trim(), checked: r.checked } : null),
    }),
  );
}

/** Yes/no question. */
export function confirm(opts: { title: string; msg?: string; ok?: string; danger?: boolean; check?: Ask['check'] }) {
  return new Promise<{ checked: boolean } | null>((resolve) =>
    dlg[1]({
      ...opts,
      ok: opts.ok ?? 'OK',
      done: (r) => resolve(r.ok ? { checked: r.checked } : null),
    }),
  );
}

/** Mount once at the app root. */
export function DialogHost() {
  return (
    <Show when={dlg[0]()} keyed>
      {(d) => <DialogBox d={d} />}
    </Show>
  );
}

function DialogBox(props: { d: Ask }) {
  const [value, setValue] = createSignal(props.d.value ?? '');
  const [checked, setChecked] = createSignal(props.d.check?.value ?? false);
  let input: HTMLInputElement | undefined;
  let okBtn: HTMLButtonElement | undefined;

  const finish = (ok: boolean) => {
    dlg[1](null);
    props.d.done({ ok, value: value(), checked: checked() });
  };

  onMount(() => (input ? (input.focus(), input.select()) : okBtn?.focus()));

  return (
    <div class={css.backdrop} classList={{ [css.dim]: true }} onPointerDown={() => finish(false)}>
      <form
        class={css.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={props.d.title}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && finish(false)}
        onSubmit={(e) => (e.preventDefault(), finish(true))}
      >
        <h2 class={css.title}>{props.d.title}</h2>
        <Show when={props.d.msg}>
          <p class={css.msg}>{props.d.msg}</p>
        </Show>
        <Show when={props.d.value !== undefined}>
          <input
            ref={input}
            class={css.input}
            value={value()}
            onInput={(e) => setValue(e.currentTarget.value)}
            spellcheck={false}
            aria-label={props.d.title}
          />
        </Show>
        <Show when={props.d.check}>
          {(c) => (
            <label class={css.check}>
              <input type="checkbox" checked={checked()} onChange={(e) => setChecked(e.currentTarget.checked)} />
              {c().label}
            </label>
          )}
        </Show>
        <div class={css.actions}>
          <Button kind="ghost" onClick={() => finish(false)}>
            Cancel
          </Button>
          <Button
            ref={okBtn}
            type="submit"
            kind="primary"
            class={props.d.danger ? css.dangerBtn : ''}
          >
            {props.d.ok}
          </Button>
        </div>
      </form>
    </div>
  );
}
