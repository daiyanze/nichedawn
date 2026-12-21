/** The change in a dated count over a span: what the extension page shows for users and ratings. No imports, so the pages can use it. */

export interface Reading { day: string; users: number }

export interface Change {
  /** the two readings compared: the latest, and the last one at least `days` before it (else the first) */
  from: Reading;
  to: Reading;
  gain: number;
  /** users gained a day between the two */
  pace: number;
}

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** The change up to the latest reading over about `span` days; null with one reading, or when the readings are closer than half of it. */
export function change(history: Reading[], span: number): Change | null {
  if (history.length < 2) return null;
  const to = history[history.length - 1];
  const before = history.filter((r) => days(r.day, to.day) >= span);
  const from = before.length ? before[before.length - 1] : history[0];
  const d = days(from.day, to.day);
  if (d < span / 2) return null;
  return { from, to, gain: to.users - from.users, pace: Math.round(((to.users - from.users) / d) * 10) / 10 };
}

