import { LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import type { Extension } from '@codemirror/state';

/** Language name for a path, e.g. "TypeScript" (no loading). */
export function langName(path: string): string | null {
  return match(path)?.name ?? null;
}

/** Load the language support for a path. Parsers are code-split and fetched on first use. */
export async function loadLang(path: string): Promise<Extension | null> {
  const desc = match(path);
  if (!desc) return null;
  try {
    return await desc.load();
  } catch {
    return null;
  }
}

function match(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return LanguageDescription.matchFilename(languages, name);
}

/** The bare Lezer parser for a path (for highlighting outside an editor). */
export async function loadParser(path: string) {
  const desc = match(path);
  if (!desc) return null;
  try {
    return (await desc.load()).language.parser;
  } catch {
    return null;
  }
}
