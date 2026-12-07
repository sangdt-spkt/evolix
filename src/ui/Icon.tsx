import type { JSX } from 'solid-js';

// Stroke icons (Lucide-style, 24×24 grid). Add new shapes to `paths`.
// Values are functions: Solid JSX is real DOM, so each use needs fresh nodes.
const paths = {
  logo: () => (
    <>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M6 8.5v3a4 4 0 0 0 4 4h5.5M18 8.5v7" />
    </>
  ),
  sidebar: () => (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </>
  ),
  branch: () => (
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="8" r="2" />
      <path d="M6 7v10M18 10a6 6 0 0 1-6 6H6" />
    </>
  ),
  files: () => <path d="M4 4h6l2 2h8v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />,
  changes: () => <path d="M12 4v8M8 8h8M8 18h8M4 2h16v20H4z" />,
  history: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  terminal: () => <path d="m5 7 5 5-5 5M12 17h7" />,
  folder: () => <path d="M3 6h6l2 2h10v11H3z" />,
  close: () => <path d="M6 6l12 12M18 6 6 18" />,
  chevron: () => <path d="m6 9 6 6 6-6" />,
  merge: () => <path d="M6 4v16M6 8c0 4 3 7 8 7M16 15a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0" />,
  check: () => <path d="m5 12 5 5 9-10" />,
  up: () => <path d="m6 15 6-6 6 6" />,
  down: () => <path d="m6 9 6 6 6-6" />,
  plus: () => <path d="M12 5v14M5 12h14" />,
  gear: () => (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    </>
  ),
  search: () => (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
  minus: () => <path d="M5 12h14" />,
  undo: () => <path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" />,
  list: () => <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  tree: () => <path d="M3 4h7M7 4v14h4M7 11h4M14 11h7M14 18h7" />,
  caret: () => <path d="m9 6 6 6-6 6" />,
  file: () => <path d="M6 3h8l4 4v14H6zM14 3v4h4" />,
  refresh: () => <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  tag: () => (
    <>
      <path d="M3 12V3h9l9 9-9 9z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </>
  ),
  cloud: () => <path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z" />,
  sun: () => (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: () => <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
} satisfies Record<string, () => JSX.Element>;

export type IconName = keyof typeof paths;

export function Icon(props: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={props.stroke ?? 2}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {paths[props.name]()}
    </svg>
  );
}
