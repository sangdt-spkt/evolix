import { askpassReply, onAsk, onAskClosed, type Ask } from '../ipc/askpass';
import { inTauri } from '../ipc/core';
import { confirm, prompt } from '../ui/Dialog';
import { notify } from './toast';

/** Open prompts, so the app can close them when their job ends. */
const open = new Map<number, AbortController>();

function title(a: Ask) {
  const p = a.prompt.toLowerCase();
  if (a.kind === 'confirm') return p.includes('authenticity of host') ? 'Unknown SSH host' : 'Confirm';
  if (p.includes('passphrase')) return 'SSH key passphrase';
  if (a.kind === 'secret') return 'Password required';
  return p.includes('username') ? 'Username required' : 'Git asks';
}

async function answer(a: Ask): Promise<string | null> {
  const ctl = new AbortController();
  open.set(a.id, ctl);
  try {
    if (a.kind === 'confirm') {
      const ok = await confirm({ title: title(a), msg: a.prompt, ok: 'Yes', signal: ctl.signal });
      return ok ? 'yes' : null;
    }
    const r = await prompt({
      title: title(a),
      msg: a.prompt,
      secret: a.kind === 'secret',
      ok: 'Continue',
      signal: ctl.signal,
    });
    return r?.value ?? null;
  } finally {
    open.delete(a.id);
  }
}

/** Show git / ssh credential prompts as dialogs. Call once at startup. */
export function startAskpass() {
  if (!inTauri) return;
  void onAsk(async (a) => {
    if (a.kind === 'info') return notify(a.prompt);
    // Closed by the app: the reply is a no-op on the Rust side.
    const value = await answer(a);
    void askpassReply(a.id, value).catch(() => {});
  });
  void onAskClosed((ids) => ids.forEach((id) => open.get(id)?.abort()));
}
