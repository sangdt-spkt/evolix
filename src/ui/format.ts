const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['week', 7 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];

const rel = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' });
const abs = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** "3 days ago", from unix seconds. */
export function ago(sec: number, now = Date.now() / 1000): string {
  const diff = sec - now;
  for (const [unit, size] of UNITS) {
    if (Math.abs(diff) >= size) return rel.format(Math.round(diff / size), unit);
  }
  return rel.format(0, 'minute');
}

/** Full local date/time, from unix seconds. */
export const when = (sec: number) => abs.format(new Date(sec * 1000));
