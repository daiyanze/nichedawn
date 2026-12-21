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
import { change } from "./change";
export { change };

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

import type { Change, Reading } from "./change";
export type { Change, Reading };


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
  /** its place by users among the extensions the scan has read with a count: in the whole store and in its category */
  rank: Rank | null;
  /** the publisher's extensions together, this one included */
  publisher: Publisher | null;
  /** the first day the scan listed it among the day's new extensions */
  found: string | null;
  /** the terms it was seen under, newest first */
  terms: TermSeen[];
  /** the rest of its detail page, when the scan has read the page since it started keeping it */
  details: ItemDetails | null;
  /** version, permission and site changes, newest first */
  changes: ItemChange[];
  /** the number of ratings each time it changed, oldest first */
  ratings: { day: string; rating: number | null; ratings: number }[];
  /** the store's related extensions that the scan has read, in the store's order */
  related: ItemHit[];
}

export interface ItemDetails {
  version: string | null;
  size: string | null;
  langs: number | null;
  mv: number | null;
  perms: string[];
  hosts: string[];
  optional: string[];
  minChrome: string | null;
  support: string | null;
  privacy: string | null;
  pubName: string | null;
  /** the day the page was read */
  read: string;
}

export interface ItemChange {
  day: string;
  kind: "version" | "perms" | "hosts";
  /** a version, or for perms and hosts a JSON list */
  before: string;
  after: string;
}

export interface Rank {
  store: number;
  storeOf: number;
  /** null without a category */
  cat: number | null;
  catOf: number | null;
}

export interface Publisher {
  items: number;
  users: number;
  /** the launch day of its oldest extension */
  first: string | null;
}

/** How the extension came up for a term: as one of its new entrants, as its leader, or as the leader of an opening (stale, low_rating or delisted). */
export interface TermSeen {
  term: string;
  role: "entrant" | "leader" | "opening";
  /** the last day it was seen so */
  day: string;
  /** for an opening, its kind; for an entrant, its rank among the term's new entrants that day */
  kind?: string;
  rank?: number;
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

/** The day tables (entrants, judged, gaps, new_items) come from the daily scan and may be missing: then there is nothing to show from them. */
async function maybe<T>(q: Promise<T[]>): Promise<T[]> {
  try {
    return await q;
  } catch (e) {
    if (missingTable(e)) return [];
    throw e;
  }
}

/** Most terms listed for one extension. */
export const TERMS_MAX = 30;

/** The terms an extension came up under. Entrants and leaders are kept by name in the day tables, so an extension with the very same name counts too. */
async function termsOf(db: Db, x: ItemRow): Promise<TermSeen[]> {
  const [ents, leads, gaps] = await Promise.all([
    maybe(all<{ term: string; day: string; rank: number }>(db, "SELECT term, max(day) AS day, min(rank) AS rank FROM entrants WHERE name = ?1 GROUP BY term", x.name)),
    maybe(all<{ term: string; day: string }>(db, "SELECT term, max(day) AS day FROM judged WHERE leader = ?1 GROUP BY term", x.name)),
    maybe(all<{ term: string; day: string; kind: string }>(db, "SELECT term, max(day) AS day, kind FROM gaps WHERE id = ?1 AND term <> '-' GROUP BY term, kind", x.id)),
  ]);
  const out: TermSeen[] = [
    ...gaps.map((g): TermSeen => ({ term: g.term, role: "opening", day: g.day, kind: g.kind })),
    ...leads.map((l): TermSeen => ({ term: l.term, role: "leader", day: l.day })),
    ...ents.map((e): TermSeen => ({ term: e.term, role: "entrant", day: e.day, rank: e.rank })),
  ];
  // one line a term: an opening says the most, then leading, then entering
  const seen = new Set<string>();
  return out.filter((t) => !seen.has(t.term) && seen.add(t.term)).sort((a, b) => b.day.localeCompare(a.day) || a.term.localeCompare(b.term)).slice(0, TERMS_MAX);
}

/** Most changes listed for one extension. */
export const CHANGES_MAX = 30;

interface DetailsRow { version: string | null; size: string | null; langs: number | null; mv: number | null; perms: string | null; hosts: string | null; optional: string | null;
  related: string | null; min_chrome: string | null; support: string | null; privacy: string | null; pub_name: string | null; read: string }

const listOf = (v: string | null): string[] => {
  try {
    const a = JSON.parse(v ?? "[]");
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** Its details, changes, ratings and the store's related extensions; all empty where the tables are not there yet. */
async function moreOf(db: Db, id: string) {
  const [[d], changes, ratings] = await Promise.all([
    maybe(all<DetailsRow>(db, "SELECT * FROM details WHERE id = ?1", id)),
    maybe(all<ItemChange>(db, `SELECT day, kind, before, after FROM changes WHERE id = ?1 ORDER BY day DESC, kind LIMIT ${CHANGES_MAX}`, id)),
    maybe(all<{ day: string; rating: number | null; ratings: number }>(db, "SELECT day, rating, ratings FROM ratings WHERE id = ?1 ORDER BY day", id)),
  ]);
  const ids = d ? listOf(d.related).filter((x) => ID.test(x)).slice(0, 20) : [];
  const found = ids.length ? await all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE id IN (${ids.map((_, i) => `?${i + 1}`).join(",")})`, ...ids) : [];
  const by = new Map(found.map((x) => [x.id, x]));
  const details: ItemDetails | null = d ? {
    version: d.version, size: d.size, langs: d.langs, mv: d.mv, perms: listOf(d.perms), hosts: listOf(d.hosts), optional: listOf(d.optional),
    minChrome: d.min_chrome, support: d.support, privacy: d.privacy, pubName: d.pub_name, read: d.read,
  } : null;
  return { details, changes, ratings, related: ids.map((x) => by.get(x)).filter((x): x is ItemHit => !!x) };
}

async function rankOf(db: Db, x: ItemRow, users: number | null): Promise<Rank | null> {
  if (users === null) return null;
  const [[s], [c]] = await Promise.all([
    all<{ above: number; n: number }>(db, "SELECT (SELECT count(*) FROM items WHERE users > ?1) AS above, (SELECT count(*) FROM items WHERE users IS NOT NULL) AS n", users),
    x.category
      ? all<{ above: number; n: number }>(db, "SELECT sum(users > ?2) AS above, count(users) AS n FROM items WHERE category = ?1", x.category, users)
      : Promise.resolve([undefined]),
  ]);
  return { store: s.above + 1, storeOf: s.n, cat: c ? (c.above ?? 0) + 1 : null, catOf: c ? c.n : null };
}

/** One extension with its readings, or null when the scan has not read it. */
export async function itemPage(db: Db, id: string): Promise<ItemPage | null> {
  if (!ID.test(id)) throw new ItemError("Not an extension id.");
  const [item] = await all<ItemRow>(db, "SELECT * FROM items WHERE id = ?1", id);
  if (!item) return null;
  const [history, gone, siblings, pub, found, terms] = await Promise.all([
    all<Reading>(db, "SELECT day, users FROM users WHERE id = ?1 AND users IS NOT NULL ORDER BY day", id),
    all<{ day: string }>(db, "SELECT day FROM items_gone WHERE id = ?1", id),
    item.publisher ? all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE publisher = ?1 AND id <> ?2 ORDER BY users DESC LIMIT 20`, item.publisher, id) : Promise.resolve([]),
    item.publisher ? all<Publisher>(db, "SELECT count(*) AS items, coalesce(sum(users), 0) AS users, min(created) AS first FROM items WHERE publisher = ?1", item.publisher) : Promise.resolve([]),
    maybe(all<{ day: string | null }>(db, "SELECT min(day) AS day FROM new_items WHERE id = ?1", id)),
    termsOf(db, item),
  ]);
  const more = await moreOf(db, id);
  const last = history[history.length - 1];
  const latest = last && (last.day >= item.read || item.users === null) ? last : item.users === null ? null : { day: item.read, users: item.users };
  return {
    item, history, latest, gone: gone[0] && gone[0].day >= item.read ? gone[0].day : null, week: change(history, 7), month: change(history, 30), siblings,
    rank: await rankOf(db, item, latest?.users ?? null), publisher: pub[0] ?? null, found: found[0]?.day ?? null, terms, ...more,
  };
}
