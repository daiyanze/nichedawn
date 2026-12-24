/**
 * Warning signs on big extensions: the things that often come before a place opens up in the store. A big
 * extension losing users, asking for new permissions or sites, changing hands, getting worse ratings, going a
 * year without an update, or still on Manifest V2 (which Chrome no longer runs). All from D1: users, changes,
 * ratings (kept since the scan began storing detail pages, 2026-12-22), details and items.
 *
 * The counts are what the store shows, rounded for big extensions, and an extension is read every day only in
 * its first 30 days: a drop or a rating is compared over 14 days or more, and a kind can be empty until two
 * readings that far apart exist.
 */
import type { Db } from "./items";

export const SIGNAL_KINDS = ["drop", "perms", "owner", "rating", "stale", "mv2"] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];

export const SIGNAL = {
  /** an extension counts from this many users */
  minUsers: 10_000,
  /** a drop: at least this share lost over at least `spanDays` */
  dropShare: 0.1,
  spanDays: 14,
  /** a rating fall: at least this much over at least `spanDays`, with this many ratings */
  ratingFall: 0.2,
  minRatings: 50,
  /** changes and readings no older than this */
  recentDays: 30,
  staleDays: 365,
  /** rows per kind */
  max: 300,
};

export interface Signal {
  id: string;
  name: string;
  users: number | null;
  category: string | null;
  updated: string | null;
  /** the day the sign was seen (for stale: the last update) */
  day: string | null;
  /** what it was and what it is: users, a rating, a publisher's name; for perms the permissions added */
  before: string | number | null;
  after: string | number | null;
}

export type Signals = Record<SignalKind, Signal[]> & { day: string };

const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const minus = (day: string, n: number) => new Date(Date.parse(day) - n * 864e5).toISOString().slice(0, 10);
const LIVE = "NOT EXISTS (SELECT 1 FROM items_gone g WHERE g.id = i.id AND g.day >= i.read)";
const ITEM = "i.id, i.name, i.users, i.category, i.updated";

/**
 * An extension's fall in rating, by the same rule as the `rating` sign: the latest reading against the last one at least
 * `spanDays` before it (readings oldest first), or null when it did not fall enough, has few ratings or was read too long ago.
 * The store's average is not one over all the ratings it counts, so nothing is worked out about the new ones alone.
 */
export function ratingFall(readings: { day: string; rating: number | null; ratings: number }[], today: string): { from: { day: string; rating: number }; to: { day: string; rating: number } } | null {
  const S = SIGNAL, to = readings.at(-1);
  if (!to || to.rating === null || to.ratings < S.minRatings || to.day < minus(today, S.recentDays)) return null;
  const from = readings.filter((r) => r.day <= minus(to.day, S.spanDays)).at(-1);
  if (!from || from.rating === null || to.rating > from.rating - S.ratingFall) return null;
  return { from: { day: from.day, rating: from.rating }, to: { day: to.day, rating: to.rating } };
}

/** The permissions and sites in `after` that `before` did not have (both JSON arrays as the details table keeps them). */
export function added(before: string | null, after: string | null): string[] {
  const parse = (s: string | null): string[] => { try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };
  const was = new Set(parse(before));
  return parse(after).filter((p) => !was.has(p));
}

/** The last part of the store's category, in words. */
export const categoryWords = (c: string | null) => (c ?? "").split("/").pop()!.replaceAll("_", " ");

/** Every kind of sign, as of `today` (the latest scan day). */
export async function signals(db: Db, today: string): Promise<Signals> {
  const S = SIGNAL, recent = minus(today, S.recentDays);
  const [drop, changed, owner, rating, stale, mv2] = await Promise.all([
    all<Signal>(db, `SELECT ${ITEM}, a.day AS day, b.users AS before, a.users AS after FROM items i
      JOIN users a ON a.id = i.id AND a.day = (SELECT max(day) FROM users u WHERE u.id = i.id)
      JOIN users b ON b.id = i.id AND b.day = (SELECT max(day) FROM users u WHERE u.id = i.id AND u.day <= date(a.day, '-${S.spanDays} day'))
      WHERE i.users >= ?1 AND b.users >= ?1 AND a.users <= b.users * ${1 - S.dropShare} AND a.day >= ?2 AND ${LIVE}
      ORDER BY b.users - a.users DESC LIMIT ${S.max}`, S.minUsers, recent),
    all<Signal & { kind: string }>(db, `SELECT ${ITEM}, c.day AS day, c.before AS before, c.after AS after, c.kind AS kind FROM changes c JOIN items i ON i.id = c.id
      WHERE c.kind IN ('perms', 'hosts') AND c.day >= ?2 AND i.users >= ?1 AND ${LIVE} ORDER BY i.users DESC LIMIT ${S.max * 2}`, S.minUsers, recent),
    all<Signal>(db, `SELECT ${ITEM}, c.day AS day, c.before AS before, c.after AS after FROM changes c JOIN items i ON i.id = c.id
      WHERE c.kind = 'publisher' AND c.day >= ?2 AND i.users >= ?1 AND ${LIVE} ORDER BY i.users DESC LIMIT ${S.max}`, S.minUsers, recent),
    all<Signal>(db, `SELECT ${ITEM}, a.day AS day, b.rating AS before, a.rating AS after FROM items i
      JOIN ratings a ON a.id = i.id AND a.day = (SELECT max(day) FROM ratings r WHERE r.id = i.id)
      JOIN ratings b ON b.id = i.id AND b.day = (SELECT max(day) FROM ratings r WHERE r.id = i.id AND r.day <= date(a.day, '-${S.spanDays} day'))
      WHERE i.users >= ?1 AND a.ratings >= ${S.minRatings} AND a.rating <= b.rating - ${S.ratingFall} AND a.day >= ?2 AND ${LIVE}
      ORDER BY b.rating - a.rating DESC, i.users DESC LIMIT ${S.max}`, S.minUsers, recent),
    all<Signal>(db, `SELECT ${ITEM}, i.updated AS day, NULL AS before, NULL AS after FROM items i
      WHERE i.users >= ?1 AND i.updated IS NOT NULL AND i.updated < ?2 AND ${LIVE} ORDER BY i.users DESC LIMIT ${S.max}`, S.minUsers, minus(today, S.staleDays)),
    all<Signal>(db, `SELECT ${ITEM}, d.read AS day, NULL AS before, 2 AS after FROM details d JOIN items i ON i.id = d.id
      WHERE d.mv = 2 AND i.users >= ?1 AND ${LIVE} ORDER BY i.users DESC LIMIT ${S.max}`, S.minUsers),
  ]);
  // a change that only took permissions away is no warning
  const perms = changed.map(({ kind, ...r }) => {
    const add = added(r.before as string, r.after as string);
    return { ...r, before: kind === "hosts" ? "sites" : "permissions", after: add.join(", ") };
  }).filter((r) => r.after).slice(0, S.max);
  return { day: today, drop, perms, owner, rating, stale, mv2 };
}
