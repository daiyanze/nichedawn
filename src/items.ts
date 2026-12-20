/**
 * One extension, looked up by name or id: what the Worker answers for /api/items (search) and
 * /api/item (the extension with every user count kept for it). The data is the D1 tables `items`,
 * `users` and `items_gone`, which the daily scan and the one-time backfill fill (scripts/d1.ts).
 *
 * The scan does not read every extension every day: one launched in the last 90 days is read about
 * once a week, any other about once a month, and a count is kept only when it changed. So a history
 * is a few dated readings, not a daily line.
 */
import { ITEMS_SCHEMA } from "./backfill";

/** The part of D1 used here, so the tests can run the same SQL on bun:sqlite. */
export interface Db {
  prepare(sql: string): { bind(...values: unknown[]): { all<T>(): Promise<{ results: T[] }> } };
}

export interface ItemRow {
  id: string;
  name: string;
  users: number | null;
  rating: number | null;
  ratings: number | null;
  category: string | null;
  /** YYYY-MM-DD */
  created: string | null;
  updated: string | null;
  site: string | null;
  publisher: string | null;
  summary: string | null;
  /** the day the scan last read the extension's page */
  read: string;
}

export type ItemHit = Pick<ItemRow, "id" | "name" | "users" | "rating" | "ratings" | "category" | "created" | "updated" | "read">;

export interface Reading { day: string; users: number }

export interface Change {
  /** the two readings compared: the latest, and the last one at least `days` before it (else the first) */
  from: Reading;
  to: Reading;
  gain: number;
  /** users gained a day between the two */
  pace: number;
}

export interface ItemPage {
  item: ItemRow;
  /** oldest first */
  history: Reading[];
  /** the newest count known: the last reading or the one on the page, whichever is later (a term check can read an extension between two page reads) */
  latest: Reading | null;
  /** the day the extension was found missing from the store, unless the scan has read its page since */
  gone: string | null;
  week: Change | null;
  month: Change | null;
  /** other extensions of the same publisher, biggest first */
  siblings: ItemHit[];
}

export class ItemError extends Error {}

/**
 * Creates the store-wide tables when they are not there yet. The scan creates them on its first run after
 * they were introduced, and the pages can be deployed before that; without this, every lookup fails until then.
 */
export async function ensureTables(db: Db): Promise<void> {
  for (const sql of ITEMS_SCHEMA.split(";").map((x) => x.trim()).filter((x) => x.startsWith("CREATE TABLE"))) await db.prepare(sql).bind().all();
}

/** True for the error a query gives when one of its tables does not exist. */
export const missingTable = (e: unknown) => /no such table/i.test(String((e as Error)?.message ?? e));

const ID = /^[a-p]{32}$/;
const HIT = "id, name, users, rating, ratings, category, created, updated, read";
export const SEARCH_MAX = 30;
const QUERY_MAX = 80;

/** The id in what was typed: an id itself, or a store address that ends in one. */
export function idIn(q: string): string | null {
  const s = q.trim();
  if (ID.test(s)) return s;
  const m = s.match(/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)\/detail\/(?:[^/?#]*\/)?([a-p]{32})(?:[/?#]|$)/);
  return m ? m[1] : null;
}

/** The words to look for in a name: lower case, five at most, none shorter than two characters unless it is the only one. */
export function words(q: string): string[] {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
  return w.length > 1 ? w.filter((x) => [...x].length >= 2) : w;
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

const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

/** Extensions for what was typed: the one with that id, else the biggest ones with every word in their name. */
export async function searchItems(db: Db, q: string): Promise<ItemHit[]> {
  if ([...q].length > QUERY_MAX) throw new ItemError("That is too long to search for.");
  const id = idIn(q);
  if (id) return all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE id = ?1`, id);
  const w = words(q);
  if (!w.length || [...w.join("")].length < 2) throw new ItemError("Type at least two characters of a name, or paste an id or a store address.");
  // instr, not LIKE: D1 caps a LIKE pattern at 50 bytes, and nothing typed has to be escaped this way
  const where = w.map((_, i) => `instr(lower(name), ?${i + 1}) > 0`).join(" AND ");
  return all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE ${where} ORDER BY users DESC LIMIT ${SEARCH_MAX}`, ...w);
}

/** Icon sizes a page may ask for, in pixels; Google's image server scales the picture with a "=s<size>" suffix. */
export const ICON_SIZES = [32, 64, 128];

/**
 * Where an extension's icon is: its address on Google's image server at the size asked for, or null when the
 * scan has not seen one. Only the address is kept; the picture is never copied (the browser loads it from Google).
 */
export async function iconUrl(db: Db, id: string, size: number): Promise<string | null> {
  if (!ID.test(id)) return null;
  const [row] = await all<{ url: string }>(db, "SELECT url FROM icons WHERE id = ?1", id);
  const s = ICON_SIZES.includes(size) ? size : 64;
  return row?.url ? `${row.url}=s${s}` : null;
}

/** Most extensions a publisher's page lists. */
export const DEV_MAX = 500;

/** Every extension of one publisher (its store id), newest first. */
export async function devItems(db: Db, id: string): Promise<ItemHit[]> {
  if (!/^[\w-]{1,80}$/.test(id)) throw new ItemError("Not a publisher id.");
  return all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE publisher = ?1 AND id NOT IN (SELECT id FROM items_gone WHERE day >= items.read) ORDER BY created DESC LIMIT ${DEV_MAX}`, id);
}

/** One extension with its readings, or null when the scan has not read it. */
export async function itemPage(db: Db, id: string): Promise<ItemPage | null> {
  if (!ID.test(id)) throw new ItemError("Not an extension id.");
  const [item] = await all<ItemRow>(db, "SELECT * FROM items WHERE id = ?1", id);
  if (!item) return null;
  const [history, gone, siblings] = await Promise.all([
    all<Reading>(db, "SELECT day, users FROM users WHERE id = ?1 AND users IS NOT NULL ORDER BY day", id),
    all<{ day: string }>(db, "SELECT day FROM items_gone WHERE id = ?1", id),
    item.publisher ? all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE publisher = ?1 AND id <> ?2 ORDER BY users DESC LIMIT 20`, item.publisher, id) : Promise.resolve([]),
  ]);
  const last = history[history.length - 1];
  const latest = last && (last.day >= item.read || item.users === null) ? last : item.users === null ? null : { day: item.read, users: item.users };
  return { item, history, latest, gone: gone[0] && gone[0].day >= item.read ? gone[0].day : null, week: change(history, 7), month: change(history, 30), siblings };
}
