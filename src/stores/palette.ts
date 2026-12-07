import { createRoot, createSignal } from 'solid-js';

/** One choice in a picker (second step of a command, e.g. which branch). */
export interface PickItem {
  label: string;
  detail?: string;
  run: () => void;
}

export type PaletteMode =
  | { kind: 'cmd' }
  | { kind: 'file' }
  | { kind: 'pick'; placeholder: string; items: PickItem[] };

/** What the palette shows; null = closed. */
function createPaletteStore() {
  const [mode, setMode] = createSignal<PaletteMode | null>(null);
  return {
    mode,
    commands: () => setMode({ kind: 'cmd' }),
    files: () => setMode({ kind: 'file' }),
    pick: (placeholder: string, items: PickItem[]) => setMode({ kind: 'pick', placeholder, items }),
    close: () => setMode(null),
  };
}

export const paletteStore = createRoot(createPaletteStore);
