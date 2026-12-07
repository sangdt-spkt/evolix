import { createRoot, createSignal, onMount, Show } from 'solid-js';
import { Button } from './Button';
import css from './overlay.module.css';

interface Ask {
  title: string;
  msg?: string;
  /** Present = show a text input with this initial value. */
  value?: string;
  /** Hidden input (password, passphrase). */
  secret?: boolean;
  /** Optional checkbox, e.g. "Switch to the new branch". */
  check?: { label: string; value: boolean };
  ok: string;
  danger?: boolean;
  done: (res: { ok: boolean; value: string; checked: boolean }) => void;
}

/** Open dialogs, first shown; later ones wait their turn. */
const [queue, setQueue] = createRoot(() => createSignal<Ask[]>([]));

/** Queue a dialog; aborting `signal` closes it as cancelled. */
function open(d: Ask, signal?: AbortSignal) {
  const close = () => {
    setQueue((q) => q.filter((x) => x !== d));
    d.done({ ok: false, value: '', checked: false });
  };
  if (signal?.aborted) return close();
  signal?.addEventListener('abort', close, { once: true });
  const done = d.done;
  d.done = (r) => {
    signal?.removeEventListener('abort', close);
    done(r);
  };
  setQueue((q) => [...q, d]);
}

interface PromptOpts {
  title: string;
  msg?: string;
  value?: string;
  ok?: string;
  check?: Ask['check'];
  /** Hidden input; the value is returned as typed, even empty. */
  secret?: boolean;
  signal?: AbortSignal;
}

/** Ask for a text value. Resolves to null when cancelled. */
export function prompt(opts: PromptOpts) {
  return new Promise<{ value: string; checked: boolean } | null>((resolve) =>
    open(
      {
        title: opts.title,
        msg: opts.msg,
        value: opts.value ?? '',
        secret: opts.secret,
        check: opts.check,
        ok: opts.ok ?? 'OK',
        done: (r) => {
          const value = opts.secret ? r.value : r.value.trim();
          resolve(r.ok && (value || opts.secret) ? { value, checked: r.checked } : null);
        },
      },
      opts.signal,
    ),
  );
}

/** Yes/no question. */
export function confirm(opts: {
  title: string;
  msg?: string;
  ok?: string;
  danger?: boolean;
  check?: Ask['check'];
  signal?: AbortSignal;
}) {
  return new Promise<{ checked: boolean } | null>((resolve) =>
    open(
      {
        ...opts,
        ok: opts.ok ?? 'OK',
        done: (r) => resolve(r.ok ? { checked: r.checked } : null),
      },
      opts.signal,
    ),
  );
}

/** Mount once at the app root. */
export function DialogHost() {
  return (
    <Show when={queue()[0]} keyed>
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
    setQueue((q) => q.filter((x) => x !== props.d));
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
            type={props.d.secret ? 'password' : 'text'}
            autocomplete="off"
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
