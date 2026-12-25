/**
 * Other stores next to the Chrome Web Store: the extensions read from them (D1 store_items) and, for each
 * term of the latest Chrome scan, what the other store has under the same words (term_stores). A term whose
 * Chrome leader has users while the other store has nothing to speak of is "open" there: a port waiting to be made.
 */
import type { StoreItem } from "./amo";
import { words } from "./amo";
import { toks } from "./check";
import { OFF_LIMITS, PORT, PORT_EDGE_WORDS, PORT_SET, WATCH_TERMS } from "./config";
import { has } from "./judge";
import type { Db } from "./items";
import type { PortSet } from "./me";
import { STORE_NAMES_SCHEMA } from "./naming";
import { PORT_ITEMS_SCHEMA } from "./portins";

export const STORES = ["firefox"] as const;
export type StoreName = (typeof STORES)[number];

export const STORES_SCHEMA = `
CREATE TABLE IF NOT EXISTS store_items (store TEXT, id TEXT, slug TEXT, name TEXT, users INTEGER, weekly INTEGER, rating REAL, ratings INTEGER,
  created TEXT, updated TEXT, site TEXT, publisher TEXT, nt TEXT, st TEXT, read TEXT, PRIMARY KEY (store, id));
CREATE INDEX IF NOT EXISTS store_items_name ON store_items (store, nt);
CREATE TABLE IF NOT EXISTS term_stores (day TEXT, term TEXT, store TEXT, n INTEGER, leader TEXT, leader_slug TEXT, leader_users INTEGER,
  first TEXT, chrome_users INTEGER, verdict TEXT, open INTEGER, PRIMARY KEY (day, term, store));
CREATE INDEX IF NOT EXISTS term_stores_term ON term_stores (term, store, day);
CREATE INDEX IF NOT EXISTS term_stores_open ON term_stores (store, day, open);
${PORT_ITEMS_SCHEMA}
${STORE_NAMES_SCHEMA}
`;

const lit = (v: unknown) =>
  v === null || v === undefined || v === "" ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replaceAll("'", "''")}'`;

const ITEM_COLS = ["store", "id", "slug", "name", "users", "weekly", "rating", "ratings", "created", "updated", "site", "publisher", "nt", "st", "read"];

/** SQL that puts a store's extensions into store_items, in pieces of `perFile` (one upload of 130,000 rows is too much). */
export function storeItemsSql(store: StoreName, items: Iterable<StoreItem>, day: string, perFile = 20_000): string[] {
  const files: string[] = [];
  let sql: string[] = [STORES_SCHEMA], rows: string[] = [], n = 0;
  const kept = ITEM_COLS.slice(2).map((c) => `${c}=excluded.${c}`).join(", ");
  const flushRows = () => {
    if (rows.length) sql.push(`INSERT INTO store_items (${ITEM_COLS.join(",")}) VALUES\n${rows.join(",\n")}\nON CONFLICT (store, id) DO UPDATE SET ${kept};`);
    rows = [];
  };
  for (const x of items) {
    rows.push(`(${[store, x.id, x.slug, x.name.slice(0, 200), x.users, x.weekly, x.rating, x.ratings, x.created, x.updated, x.site, x.publisher?.slice(0, 100), words(x.name), words(x.summary).slice(0, 400), day].map(lit).join(",")})`);
    if (rows.length >= 50) flushRows();
    if (++n % perFile === 0) { flushRows(); files.push(sql.join("\n")); sql = [STORES_SCHEMA]; }
  }
  flushRows();
  if (sql.length > 1 || !files.length) files.push(sql.join("\n"));
  return files;
}

/** What matching a term needs of an extension. */
export interface MatchItem { id: string; slug: string; name: string; users: number | null; created: string | null; nt: string; st: string }

/** One page of a store's extensions, in the order of their ids; the next page starts after the last id of this one. */
export const itemsPageSql = (store: StoreName, after: string, limit: number = PORT.itemsPerPage) =>
  `SELECT id, slug, name, users, created, nt, st FROM store_items WHERE store = ${lit(store)} AND id > '${after.replaceAll("'", "''")}' ORDER BY id LIMIT ${limit}`;

/** SQL that drops the extensions of a store that no read has seen since `before` (they left the store). */
export const staleSql = (store: StoreName, before: string) => `DELETE FROM store_items WHERE store = ${lit(store)} AND read < ${lit(before)};`;

export interface TermIn { term: string; verdict: string | null; chrome_users: number | null }
export interface Match { term: string; n: number; first: string | null; slug: string; name: string; users: number | null }

/** A term as the words to look for; null when it has none. */
export const pattern = (term: string) => { const t = toks(term); return t.length ? `% ${t.join(" ")} %` : null; };

const likeWord = (col: string, w: string) => [w, w + "s", w + "es"].map((v) => `${col} LIKE ${lit(`% ${v} %`)}`).join(" OR ");

/**
 * Where the store's extension has the term the way the Chrome scan counts one (pipeline.matchTerm): every
 * word in the name, in any order and plurals too, or the words in a row in the summary. Matching only the
 * words in a row, as before, called a term open in Firefox when it had the same extensions under another
 * word order ("Email Tracker for Gmail" for "gmail email tracker").
 */
export function matchWhere(term: string, alias = "s"): string | null {
  const t = toks(term);
  if (!t.length) return null;
  const name = t.map((w) => `(${likeWord(`${alias}.nt`, w)})`).join(" AND ");
  const p = t.join(" ");
  return `((${name}) OR ${alias}.st LIKE ${lit(`% ${p} %`)} OR ${alias}.st LIKE ${lit(`% ${p}s %`)})`;
}

/**
 * One query for several terms: per term, how many of the store's extensions have it (matchWhere), the
 * earliest creation day among them, and the one with most users. For the SQLite of scripts/match.ts, not for D1:
 * it reads every extension once per term, which D1 cuts off as too much work, and D1 joins 5 SELECTs at most.
 */
export function matchSql(store: StoreName, terms: string[]): string {
  const parts = terms.map((t) => [t, matchWhere(t)] as const).filter((v): v is [string, string] => !!v[1])
    .map(([t, w]) => `SELECT ${lit(t)} AS term, s.id, s.slug, s.name, s.users, s.created FROM store_items s WHERE s.store = ${lit(store)} AND ${w}`);
  if (!parts.length) return "SELECT NULL AS term WHERE 0";
  return `SELECT term, n, first, slug, name, users FROM (
  SELECT term, slug, name, users, count(*) OVER (PARTITION BY term) AS n, min(created) OVER (PARTITION BY term) AS first,
    row_number() OVER (PARTITION BY term ORDER BY users DESC, id) AS rn
  FROM (${parts.join("\n  UNION ALL ")})) WHERE rn = 1`;
}

/**
 * True for a term that names something to build: two words or more (or a watched term), no one-letter word,
 * no word twice, and no joining word at either end. The scan's terms are pieces of names, and pieces like
 * "x do", "claude claude" or "it for youtube" have big Chrome extensions behind them without being a need.
 */
export function wholeTerm(term: string): boolean {
  const t = toks(term);
  if (WATCH_TERMS.includes(t.join(" "))) return true;
  if (t.length < 2 || t.some((w) => w.length < 2) || new Set(t).size < t.length) return false;
  return !PORT_EDGE_WORDS.includes(t[0] ?? "") && !PORT_EDGE_WORDS.includes(t[t.length - 1] ?? "");
}

/** True when the term is open in the store: a whole term outside the off-limits categories, Chrome's leader has users, the other store's biggest match has next to none. `set`: how many both are (portset.ts). */
export const isOpen = (store: StoreName, term: string, chromeUsers: number | null, leaderUsers: number | null, set: PortSet["firefox"] = PORT_SET.first.firefox) =>
  wholeTerm(term) && !has(term, OFF_LIMITS).length && (chromeUsers ?? 0) >= set.chromeUsers && (leaderUsers ?? 0) < set.otherUsers;

/** SQL that replaces a day's term_stores rows of one store. Terms without a match get a row too (n = 0). `open` is by the first conditions, for the job's own report; the site goes by the saved ones when it reads. */
export function termStoresSql(store: StoreName, day: string, terms: TermIn[], matches: Match[]): string {
  const by = new Map(matches.map((m) => [m.term, m]));
  const sql = [STORES_SCHEMA, `DELETE FROM term_stores WHERE day = ${lit(day)} AND store = ${lit(store)};`];
  const rows = terms.filter((t) => pattern(t.term)).map((t) => {
    const m = by.get(t.term);
    return `(${[day, t.term, store, m?.n ?? 0, m?.name.slice(0, 200), m?.slug, m ? m.users ?? 0 : null, m?.first, t.chrome_users, t.verdict, isOpen(store, t.term, t.chrome_users, m?.users ?? null) ? 1 : 0].map(lit).join(",")})`;
  });
  for (let i = 0; i < rows.length; i += 50)
    sql.push(`INSERT OR REPLACE INTO term_stores (day, term, store, n, leader, leader_slug, leader_users, first, chrome_users, verdict, open) VALUES\n${rows.slice(i, i + 50).join(",\n")};`);
  return sql.join("\n");
}

/** What another store has under a term, from the latest day that looked. */
export interface TermStore {
  store: StoreName;
  day: string;
  term: string;
  /** extensions with the term in their name or summary */
  n: number;
  leader: string | null;
  leader_slug: string | null;
  leader_users: number | null;
  /** the day the earliest of them was created */
  first: string | null;
  /** users of the term's biggest Chrome extension that day */
  chrome_users: number | null;
  verdict: string | null;
  open: number;
}

const COLS = "store, day, term, n, leader, leader_slug, leader_users, first, chrome_users, verdict, open";

const byRule = (r: TermStore, set?: PortSet["firefox"]): TermStore => ({ ...r, open: isOpen(r.store, r.term, r.chrome_users, r.leader_users, set) ? 1 : 0 });

/** The other stores' latest answer for one term; empty when none has looked at it. */
export async function termStores(db: Db, term: string, set?: PortSet["firefox"]): Promise<TermStore[]> {
  const t = term.trim().toLowerCase().slice(0, 80);
  if (!t) return [];
  const { results } = await db.prepare(
    `SELECT ${COLS} FROM term_stores a WHERE term = ? AND day = (SELECT max(day) FROM term_stores b WHERE b.term = a.term AND b.store = a.store) ORDER BY store`).bind(t).all<TermStore>();
  return results.map((r) => byRule(r, set));
}

export interface Ports { day: string | null; rows: TermStore[] }

/** The terms open in another store on the latest day that store was read, the biggest Chrome leader first. */
export async function ports(db: Db, set: PortSet["firefox"] = PORT_SET.first.firefox): Promise<Ports> {
  const read = STORES.map(async (store) => {
    const day = (await db.prepare("SELECT max(day) AS day FROM term_stores WHERE store = ?").bind(store).all<{ day: string | null }>()).results[0]?.day ?? null;
    return { day, rows: day ? (await db.prepare(`SELECT ${COLS} FROM term_stores WHERE store = ? AND day = ? AND chrome_users >= ? AND coalesce(leader_users, 0) < ? ORDER BY chrome_users DESC, term`).bind(store, day, set.chromeUsers, set.otherUsers).all<TermStore>()).results : [] };
  });
  const all = await Promise.all(read);
  return { day: all.map((x) => x.day).sort().at(-1) ?? null, rows: all.flatMap((x) => x.rows).map((r) => byRule(r, set)).filter((r) => r.open) };
}

/** The address of an extension in its store. */
export const storeUrl = (store: string, slug: string) =>
  store === "firefox" ? `https://addons.mozilla.org/firefox/addon/${encodeURIComponent(slug)}/` : "";
/** Mozilla's page of an add-on's reviews with that many stars. */
export const firefoxReviews = (slug: string, stars: number) => `${storeUrl("firefox", slug)}reviews/?score=${stars}`;
export const STORE_LABEL: Record<string, string> = { firefox: "Firefox", chrome: "Chrome" };
