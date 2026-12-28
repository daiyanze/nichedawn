/**
 * One extension, looked up by name or id: what the Worker answers for /api/items (search) and
 * /api/item (the extension with every user count kept for it). The data is the D1 tables `items`,
 * `users` and `items_gone`, which the daily scan and the one-time backfill fill (scripts/d1.ts).
 *
 * The scan does not read every extension every day: the older, the less often (refresh.ts), and a count is kept only when it changed. So a history
 * is a few dated readings, not a daily line.
 */
import { ITEMS_SCHEMA } from "./backfill";
import { change } from "./change";
import type { Few } from "./few";
import { recentSince } from "./namecounts";
import { grams } from "./terms";
export { change };
import { idsWith, type NameFiles } from "./search";
import { ID, idIn } from "./storeid";
export { idIn };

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

import type { Change, ItemChange, Reading } from "./change";
export type { Change, ItemChange, Reading };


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
  /** the store page says it offers in-app purchases, as its developer declares. false: it does not say so, which is not "free". null: not read since the scan keeps it */
  iap: boolean | null;
  /** what changed on its page (name, summary, version, permissions, sites, publisher), newest first */
  changes: ItemChange[];
  /** the number of ratings each time it changed, oldest first */
  ratings: { day: string; rating: number | null; ratings: number }[];
  /** the store's related extensions that the scan has read, in the store's order */
  related: ItemHit[];
  /** extensions of the same category (and other publishers) with a word of its name, biggest first */
  similar: ItemHit[];
  /** the terms in its name, with how many extensions carry each */
  keywords: Keyword[];
  /** many users and few ratings (few.ts); the Worker adds it, as it comes from the build */
  few?: Few | null;
}

export interface Keyword {
  term: string;
  /** extensions with the term in their name, this one included */
  names: number;
  /** of those, launched in the last 90 days */
  recent: number;
  /** the scan has checked this term (it has a page) */
  checked: boolean;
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
export async function ensureTables(db: Db, schema = ITEMS_SCHEMA): Promise<void> {
  for (const sql of schema.split(";").map((x) => x.trim()).filter((x) => x.startsWith("CREATE TABLE"))) await db.prepare(sql).bind().all();
}

/** True for the error a query gives when one of its tables does not exist. */
export const missingTable = (e: unknown) => /no such table/i.test(String((e as Error)?.message ?? e));

const HIT = "id, name, users, rating, ratings, category, created, updated, read";
export const SEARCH_MAX = 30;
const QUERY_MAX = 80;

/** The words to look for in a name: lower case, five at most, none shorter than two characters unless it is the only one. */
export function words(q: string): string[] {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
  return w.length > 1 ? w.filter((x) => [...x].length >= 2) : w;
}

const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

/** Extensions for what was typed: the one with that id, else the biggest ones with every word in their name. names: the files to look in (search.ts); without them D1 walks every name. */
export async function searchItems(db: Db, q: string, names?: () => Promise<NameFiles | null>): Promise<ItemHit[]> {
  if ([...q].length > QUERY_MAX) throw new ItemError("That is too long to search for.");
  const id = idIn(q);
  if (id) return all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE id = ?1`, id);
  const w = words(q);
  if (!w.length || [...w.join("")].length < 2) throw new ItemError("Type at least two characters of a name, or paste an id or a store address.");
  // twice as many as are shown: D1 may have newer numbers than the files, or not have one of them yet
  const files = await names?.(), ids = files && (await idsWith(files, w, SEARCH_MAX * 2));
  if (ids) return ids.length ? all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE id IN (SELECT value FROM json_each(?1)) ORDER BY users DESC LIMIT ${SEARCH_MAX}`, JSON.stringify(ids)) : [];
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
export async function maybe<T>(q: Promise<T[]>): Promise<T[]> {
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

export interface DetailsRow { version: string | null; size: string | null; langs: number | null; mv: number | null; perms: string | null; hosts: string | null; optional: string | null;
  related: string | null; min_chrome: string | null; support: string | null; privacy: string | null; pub_name: string | null; read: string }

const listOf = (v: string | null): string[] => {
  try {
    const a = JSON.parse(v ?? "[]");
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** A row of details as the pages have it. */
export const detailsOf = (d: DetailsRow): ItemDetails => ({
  version: d.version, size: d.size, langs: d.langs, mv: d.mv, perms: listOf(d.perms), hosts: listOf(d.hosts), optional: listOf(d.optional),
  minChrome: d.min_chrome, support: d.support, privacy: d.privacy, pubName: d.pub_name, read: d.read,
});
/** Whether its page says it offers in-app purchases; null without a row: not read since the scan keeps it. */
export const iapOf = (r: { iap: number } | undefined): boolean | null => (r ? r.iap === 1 : null);

/** Its details, changes, ratings and the store's related extensions; all empty where the tables are not there yet. */
async function moreOf(db: Db, id: string) {
  const [[d], changes, ratings, [paid]] = await Promise.all([
    maybe(all<DetailsRow>(db, "SELECT * FROM details WHERE id = ?1", id)),
    maybe(all<ItemChange>(db, `SELECT day, kind, before, after FROM changes WHERE id = ?1 ORDER BY day DESC, kind LIMIT ${CHANGES_MAX}`, id)),
    maybe(all<{ day: string; rating: number | null; ratings: number }>(db, "SELECT day, rating, ratings FROM ratings WHERE id = ?1 ORDER BY day", id)),
    maybe(all<{ iap: number }>(db, "SELECT iap FROM iap WHERE id = ?1", id)),
  ]);
  const ids = d ? listOf(d.related).filter((x) => ID.test(x)).slice(0, 20) : [];
  const found = ids.length ? await all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE id IN (${ids.map((_, i) => `?${i + 1}`).join(",")})`, ...ids) : [];
  const by = new Map(found.map((x) => [x.id, x]));
  return { details: d ? detailsOf(d) : null, iap: iapOf(paid), changes, ratings, related: ids.map((x) => by.get(x)).filter((x): x is ItemHit => !!x) };
}

/** Most keywords and similar extensions shown. */
export const KEYWORDS_MAX = 8;
export const SIMILAR_MAX = 12;

/** The terms of a name worth looking up: runs of two or three words first, then single words, at most KEYWORDS_MAX. */
export function nameTerms(name: string): string[] {
  const g = [...grams(name)];
  const runs = g.filter((t) => t.includes(" ")), single = g.filter((t) => !t.includes(" "));
  return [...runs.sort((a, b) => a.split(" ").length - b.split(" ").length), ...single].slice(0, KEYWORDS_MAX);
}

const marks = (v: unknown[]) => v.map((_, i) => `?${i + 1}`).join(",");
/** What the scan counted for these terms (namecounts.ts); a term without an entry is in one name only. null before its first count. */
async function countsOf(db: Db, terms: string[]): Promise<Map<string, { names: number; recent: number }> | null> {
  const rows = await maybe(all<{ term: string; names: number; recent: number }>(db, `SELECT term, names, recent FROM name_terms WHERE term IN ('', ${marks(terms)})`, ...terms));
  return rows.some((r) => r.term === "") ? new Map(rows.map((r) => [r.term, r])) : null;
}

/** For each term, how many names carry it and how many of those launched in the last 90 days: as the scan counted them (namecounts.ts), and before its first count by one pass over the table. */
async function keywordsOf(db: Db, x: ItemRow): Promise<Keyword[]> {
  const terms = nameTerms(x.name);
  if (!terms.length) return [];
  const since = recentSince();
  const some = marks(terms);
  const known = () => maybe(all<{ term: string }>(db, `SELECT DISTINCT term FROM judged WHERE term IN (${some})`, ...terms));
  const counts = await countsOf(db, terms);
  if (counts) {
    const has = new Set((await known()).map((c) => c.term));
    // no row: this name is the only one with it
    return terms.map((term) => ({ term, names: counts.get(term)?.names ?? 1, recent: counts.get(term)?.recent ?? ((x.created ?? "") >= since ? 1 : 0), checked: has.has(term) }));
  }
  const cols = terms.map((_, i) => `sum(instr(lower(name), ?${i + 2}) > 0) AS n${i}, sum(instr(lower(name), ?${i + 2}) > 0 AND created >= ?1) AS r${i}`).join(", ");
  const [[row], checked] = await Promise.all([
    all<Record<string, number | null>>(db, `SELECT ${cols} FROM items`, since, ...terms),
    known(),
  ]);
  const has = new Set(checked.map((c) => c.term));
  return terms.map((term, i) => ({ term, names: row?.[`n${i}`] ?? 0, recent: row?.[`r${i}`] ?? 0, checked: has.has(term) })).filter((k) => k.names > 0);
}

/** Extensions in the same category, from other publishers, with one of the longer words of its name. */
export async function similarOf(db: Db, x: ItemRow): Promise<ItemHit[]> {
  let words = [...grams(x.name)].filter((t) => !t.includes(" ")).slice(0, 6);
  if (!words.length) return [];
  // a word no other name has would be looked for through the whole category
  const counts = await countsOf(db, words);
  if (counts) words = words.filter((w) => counts.has(w));
  if (!words.length) return [];
  const any = words.map((_, i) => `instr(lower(name), ?${i + 4}) > 0`).join(" OR ");
  // written out, not "?2 IS NULL OR": so it walks the category's own extensions from the biggest down, not the whole store's
  return all<ItemHit>(db, `SELECT ${HIT} FROM items WHERE id <> ?1 AND ${x.category ? "category = ?2" : "?2 IS NULL"} AND (?3 IS NULL OR publisher IS NOT ?3) AND (${any})
    ORDER BY users DESC LIMIT ${SIMILAR_MAX}`, x.id, x.category, x.publisher, ...words);
}

/** What the scan counted over the whole store (TALLY_SQL), as tallies[what][value]; null before the first scan that counts. */
export async function talliesOf(db: Db): Promise<Record<string, Record<string, number>> | null> {
  const rows = await maybe(all<{ what: string; value: string; n: number }>(db, "SELECT what, value, n FROM tallies"));
  if (!rows.length) return null;
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r.what] ??= {})[r.value] = r.n;
  return out;
}

async function rankOf(db: Db, x: ItemRow, users: number | null): Promise<Rank | null> {
  if (users === null) return null;
  const counted = (await talliesOf(db))?.counted;
  if (counted) {
    const ahead = async (category: string) => (await all<{ n: number }>(db, "SELECT coalesce(sum(n), 0) AS n FROM places WHERE category = ?1 AND users > ?2", category, users))[0].n;
    const [store, cat] = await Promise.all([ahead(""), x.category ? ahead(x.category) : null]);
    return { store: store + 1, storeOf: counted[""] ?? 0, cat: cat === null ? null : cat + 1, catOf: cat === null ? null : counted[x.category!] ?? 0 };
  }
  const [[s], [c]] = await Promise.all([
    all<{ above: number; n: number }>(db, "SELECT (SELECT count(*) FROM items WHERE users > ?1) AS above, (SELECT count(*) FROM items WHERE users IS NOT NULL) AS n", users),
    x.category
      ? all<{ above: number; n: number }>(db, "SELECT sum(users > ?2) AS above, count(users) AS n FROM items WHERE category = ?1", x.category, users)
      : Promise.resolve([undefined]),
  ]);
  return { store: s.above + 1, storeOf: s.n, cat: c ? (c.above ?? 0) + 1 : null, catOf: c ? c.n : null };
}

/** The newest count known, from the last reading and the page. */
export const latestOf = (item: ItemRow, last: Reading | undefined): Reading | null =>
  last && (last.day >= item.read || item.users === null) ? last : item.users === null ? null : { day: item.read, users: item.users };
export const goneOf = (item: ItemRow, gone: { day: string } | undefined) => (gone && gone.day >= item.read ? gone.day : null);

/** What the public summary says about an extension (summary.ts): three lookups by id, none of the store-wide counts of itemPage. */
export type ItemBrief = Pick<ItemPage, "item" | "latest" | "gone">;
export async function itemBrief(db: Db, id: string): Promise<ItemBrief | null> {
  if (!ID.test(id)) return null;
  const [[item], [last], [gone]] = await Promise.all([
    all<ItemRow>(db, "SELECT * FROM items WHERE id = ?1", id),
    all<Reading>(db, "SELECT day, users FROM users WHERE id = ?1 AND users IS NOT NULL ORDER BY day DESC LIMIT 1", id),
    all<{ day: string }>(db, "SELECT day FROM items_gone WHERE id = ?1", id),
  ]);
  return item ? { item, latest: latestOf(item, last), gone: goneOf(item, gone) } : null;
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
  const [more, similar, keywords] = await Promise.all([moreOf(db, id), similarOf(db, item), keywordsOf(db, item)]);
  const latest = latestOf(item, history[history.length - 1]);
  return {
    item, history, latest, gone: goneOf(item, gone[0]), week: change(history, 7), month: change(history, 30), siblings,
    rank: await rankOf(db, item, latest?.users ?? null), publisher: pub[0] ?? null, found: found[0]?.day ?? null, terms, ...more, similar, keywords,
  };
}
