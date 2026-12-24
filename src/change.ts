/**
 * What changed about an extension: a dated count over a span (users and ratings), and what one line of the table `changes` says
 * in words. No imports, so the pages can use it.
 */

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


/** The last count read up to a week before a day, on it and a week after it; null where nothing was read by then, or the week is not over. `read`: the last day the page was read. */
export function around(history: Reading[], day: string, read: string, span = 7): [before: number | null, on: number | null, after: number | null] {
  const at = (n: number) => {
    const d = new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
    return d > read ? null : history.filter((r) => r.day <= d).at(-1)?.users ?? null;
  };
  return [at(-span), at(0), at(span)];
}

/** What the scan compares between two readings of an extension's page. */
export type ChangeKind = "name" | "summary" | "version" | "perms" | "hosts" | "publisher";
/** before, after: the words themselves; for perms and hosts a JSON list. */
export interface ItemChange { day: string; kind: ChangeKind; before: string; after: string }

/** What a change of permissions or sites added and took away. */
export function listChange(before: string, after: string): { added: string[]; removed: string[] } {
  const parse = (s: string) => {
    try {
      const a = JSON.parse(s);
      return Array.isArray(a) ? (a as string[]) : [];
    } catch {
      return [];
    }
  };
  const b = new Set(parse(before)), a = new Set(parse(after));
  return { added: [...a].filter((x) => !b.has(x)), removed: [...b].filter((x) => !a.has(x)) };
}

/** What one change says: the new name, summary or version, or the permissions or sites added and removed. */
export function changeText(kind: ChangeKind, before: string, after: string): string {
  if (kind === "name") return `Name “${before}” to “${after}”`;
  if (kind === "summary") return `Summary “${before}” to “${after}”`;
  if (kind === "version") return `Version ${before} to ${after}`;
  if (kind === "publisher") return `Publisher name ${before} to ${after}`;
  const { added, removed } = listChange(before, after), what = kind === "perms" ? "permissions" : "sites";
  return [added.length && `Added ${what}: ${added.join(", ")}`, removed.length && `Removed ${what}: ${removed.join(", ")}`].filter(Boolean).join(". ") || `Same ${what}, in another order`;
}
