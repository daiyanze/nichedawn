/**
 * The one-time backfill: every extension in the store read once, so that names, launch dates and user
 * counts are known for all of them and not only for the ones that appeared since the first scan.
 *
 * scripts/backfill.ts reads the pages on your own machine into a folder; scripts/backfill-import.ts
 * copies the result into the data repository (backfill/items-<a..p>.csv) and into D1 (items, users).
 * This file holds the parts of both that need no network.
 */
import { RISING_FLOOR } from "./config";
import { csv, parseCsv } from "./csv";
import { ICON } from "./cws";
import type { Item } from "./types";

/** One line of items.jsonl: an extension as its detail page showed it, and the day (Tokyo) it was read. */
export interface Read extends Item {
  read: string;
}

const ID = /^[a-p]{32}$/;

/** items.jsonl as a map; a later line for the same id replaces an earlier one, a cut last line is skipped. */
export function parseReads(text: string): Map<string, Read> {
  const out = new Map<string, Read>();
  for (const line of text.split("\n")) {
    if (!line) continue;
    try {
      const x = JSON.parse(line) as Read;
      if (x && typeof x.id === "string" && ID.test(x.id) && typeof x.read === "string") out.set(x.id, x);
    } catch {
      /* the run was stopped in the middle of this line: the id is read again */
    }
  }
  return out;
}

export const COLS = ["id", "name", "users", "rating", "ratings", "category", "created", "updated", "site", "publisher", "summary", "read", "icon"] as const;
const READ = COLS.indexOf("read");
/** Files written before the icon column have one column less: a row is complete from `read` on. */
export const MIN_COLS = READ + 1;
/** The columns of the items table: all but the icon, which has a table of its own (icons). */
const ITEM_TABLE_COLS = COLS.slice(0, MIN_COLS);
const iso = (t: number | null | undefined) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : "");
export const row = (x: Read): (string | number)[] =>
  [x.id, x.name, x.users ?? "", x.rating ?? "", x.nr ?? "", x.cat ?? "", iso(x.created), iso(x.updated), x.site ?? "", x.pub?.id ?? "", x.desc ?? "", x.read, x.icon ?? ""];

/**
 * The files for the data repository: one CSV per first letter of the id (16 files of a few MB each, where
 * one file of everything would pass GitHub's size limit). `old` is what the files held before: a row is
 * replaced only by a newer reading, so importing twice, or a second backfill, loses nothing.
 */
export function shardFiles(reads: Iterable<Read>, old: Record<string, string> = {}): Record<string, string> {
  const by = new Map<string, Map<string, (string | number)[]>>();
  const put = (r: (string | number)[]) => {
    const id = String(r[0]);
    if (!ID.test(id)) return;
    const m = by.get(id[0]) ?? by.set(id[0], new Map()).get(id[0])!;
    const was = m.get(id);
    if (!was || String(was[READ]) <= String(r[READ])) m.set(id, r);
  };
  for (const text of Object.values(old))
    for (const r of parseCsv(text).slice(1)) if (r.length >= MIN_COLS) put([...r, ...Array(Math.max(0, COLS.length - r.length)).fill("")]);
  for (const x of reads) put(row(x));
  const out: Record<string, string> = {};
  for (const [letter, m] of [...by].sort()) out[`backfill/items-${letter}.csv`] = csv([[...COLS], ...[...m.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1))]);
  return out;
}

// The two indexes by users hold the order of the lists and the name too, so a page far down a list and a search for a word in the names walk the
// index alone, not the wide rows of the table. They are written when an extension's users or name change. One for each other order would be written
// for every extension read again, 70,000 a day, and a written row costs a thousand times a read one
export const ITEMS_SCHEMA = `
CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, name TEXT, users INTEGER, rating REAL, ratings INTEGER, category TEXT,
  created TEXT, updated TEXT, site TEXT, publisher TEXT, summary TEXT, read TEXT);
CREATE INDEX IF NOT EXISTS items_created ON items (created);
CREATE INDEX IF NOT EXISTS items_users_name ON items (users DESC, id, name);
DROP INDEX IF EXISTS items_users;
CREATE INDEX IF NOT EXISTS items_publisher ON items (publisher);
CREATE INDEX IF NOT EXISTS items_category_users_name ON items (category, users DESC, id, name);
DROP INDEX IF EXISTS items_category_users;
DROP INDEX IF EXISTS items_category;
CREATE TABLE IF NOT EXISTS users (id TEXT, day TEXT, users INTEGER, PRIMARY KEY (id, day));
CREATE TABLE IF NOT EXISTS items_gone (id TEXT PRIMARY KEY, day TEXT);
CREATE INDEX IF NOT EXISTS items_gone_day ON items_gone (day);
CREATE INDEX IF NOT EXISTS users_day ON users (day);
CREATE TABLE IF NOT EXISTS icons (id TEXT PRIMARY KEY, url TEXT, read TEXT);
CREATE TABLE IF NOT EXISTS details (id TEXT PRIMARY KEY, version TEXT, size TEXT, langs INTEGER, mv INTEGER, perms TEXT, hosts TEXT, optional TEXT,
  related TEXT, min_chrome TEXT, support TEXT, privacy TEXT, pub_name TEXT, read TEXT);
CREATE TABLE IF NOT EXISTS changes (id TEXT, day TEXT, kind TEXT, before TEXT, after TEXT, PRIMARY KEY (id, day, kind));
CREATE TABLE IF NOT EXISTS ratings (id TEXT, day TEXT, rating REAL, ratings INTEGER, PRIMARY KEY (id, day));
CREATE TABLE IF NOT EXISTS iap (id TEXT PRIMARY KEY, iap INTEGER, read TEXT);
CREATE TABLE IF NOT EXISTS tallies (what TEXT, value TEXT, n INTEGER, PRIMARY KEY (what, value)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS places (category TEXT, users INTEGER, n INTEGER, PRIMARY KEY (category, users)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rising (id TEXT PRIMARY KEY, users INTEGER, day TEXT, before INTEGER, before_day TEXT, gain INTEGER, growth REAL, pace REAL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS rising_gain ON rising (gain DESC, id);
CREATE INDEX IF NOT EXISTS rising_growth ON rising (growth DESC, id) WHERE before >= ${RISING_FLOOR};
`;

/**
 * SQL that counts the store once, after the items of a day are in, so that no page has to: D1 bills every row a query
 * walks, and each of these counts walks all 400,000. tallies: how many extensions there are ('store'), have a user count
 * ('counted'), are in a category ('category'), and say yes or no to in-app purchases ('iap'). places: for each user count
 * there is, how many extensions have it. In 'counted' and places the category '' is the whole store. A written row costs a
 * thousand times a read one, so in places only the counts that changed are written.
 */
export const TALLY_SQL = `
DELETE FROM tallies;
INSERT INTO tallies (what, value, n) SELECT 'category', category, count(*) FROM items WHERE category <> '' GROUP BY category;
INSERT INTO tallies (what, value, n) SELECT 'counted', category, count(users) FROM items WHERE category <> '' GROUP BY category;
INSERT INTO tallies (what, value, n) SELECT 'iap', CASE iap WHEN 1 THEN 'yes' ELSE 'no' END, count(*) FROM iap WHERE iap IN (0, 1) GROUP BY iap;
INSERT INTO tallies (what, value, n) SELECT 'counted', '', count(users) FROM items;
INSERT INTO tallies (what, value, n) SELECT 'store', '', count(*) FROM items;
INSERT INTO places (category, users, n) SELECT category, users, count(*) FROM items WHERE category <> '' AND users IS NOT NULL GROUP BY category, users
  ON CONFLICT (category, users) DO UPDATE SET n = excluded.n WHERE n <> excluded.n;
INSERT INTO places (category, users, n) SELECT '', users, count(*) FROM items WHERE users IS NOT NULL GROUP BY users
  ON CONFLICT (category, users) DO UPDATE SET n = excluded.n WHERE n <> excluded.n;
DELETE FROM places WHERE category <> '' AND NOT EXISTS (SELECT 1 FROM items i WHERE i.category = places.category AND i.users = places.users);
DELETE FROM places WHERE category = '' AND NOT EXISTS (SELECT 1 FROM items i WHERE i.users = places.users);
`;

const lit = (v: unknown) =>
  v === null || v === undefined || v === "" ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replaceAll("'", "''")}'`;

/**
 * SQL that puts rows (in COLS order; the icon may be missing) into items, and their icon addresses into icons;
 * an extension's row is replaced only by a reading at least as new. A row without an icon keeps the one known.
 */
export function upsertSql(rows: unknown[][]): string[] {
  const out: string[] = [];
  for (let i = 0; i < rows.length; i += 50) {
    const part = rows.slice(i, i + 50);
    out.push(`INSERT INTO items (${ITEM_TABLE_COLS.join(",")}) VALUES\n${part.map((r) => `(${r.slice(0, MIN_COLS).map(lit).join(",")})`).join(",\n")}\n` +
      `ON CONFLICT (id) DO UPDATE SET name=excluded.name, users=excluded.users, rating=excluded.rating, ratings=excluded.ratings, category=excluded.category,` +
      ` created=excluded.created, updated=excluded.updated, site=excluded.site, publisher=excluded.publisher, summary=excluded.summary, read=excluded.read WHERE excluded.read >= items.read;`);
    const icons = part.filter((r) => typeof r[MIN_COLS] === "string" && ICON.test(r[MIN_COLS] as string));
    if (icons.length)
      out.push(`INSERT INTO icons (id, url, read) VALUES\n${icons.map((r) => `(${[r[0], r[MIN_COLS], r[READ]].map(lit).join(",")})`).join(",\n")}\n` +
        `ON CONFLICT (id) DO UPDATE SET url=excluded.url, read=excluded.read WHERE excluded.read >= icons.read;`);
  }
  return out;
}

/**
 * SQL for D1, in pieces of `perFile` extensions (one file of 400,000 rows is too much for one upload).
 * items: one row per extension, replaced only by a newer reading. users: the count on the day it was
 * read, unless the daily scan already kept a count for that extension and day.
 */
export function itemsSql(reads: Iterable<Read>, perFile = 20_000): string[] {
  return rowsSql((function* () { for (const x of reads) yield row(x); })(), perFile);
}

const USERS = COLS.indexOf("users");
const NUMERIC = [USERS, COLS.indexOf("rating"), COLS.indexOf("ratings")];

/** A row of backfill/items-<a..p>.csv as upsertSql takes it: the three counts as numbers, null when blank or not a row. */
export function csvRow(r: string[]): (string | number)[] | null {
  if (r.length < MIN_COLS || !ID.test(r[0])) return null;
  return r.map((v, i) => (NUMERIC.includes(i) && v !== "" && Number.isFinite(Number(v)) ? Number(v) : v));
}

/** itemsSql for rows already in COLS order (what the data repository's backfill files hold). */
export function rowsSql(all: Iterable<(string | number)[]>, perFile = 20_000): string[] {
  const files: string[] = [];
  let rows: (string | number)[][] = [];
  const flush = () => {
    if (!rows.length) return;
    const sql = [ITEMS_SCHEMA];
    for (let i = 0; i < rows.length; i += 50) {
      const part = rows.slice(i, i + 50);
      sql.push(...upsertSql(part));
      const counted = part.filter((r) => typeof r[USERS] === "number");
      if (counted.length) sql.push(`INSERT OR IGNORE INTO users (id, day, users) VALUES\n${counted.map((r) => `(${lit(r[0])},${lit(r[READ])},${r[USERS]})`).join(",\n")};`);
    }
    files.push(sql.join("\n"));
    rows = [];
  };
  for (const r of all) {
    rows.push(r);
    if (rows.length >= perFile) flush();
  }
  flush();
  return files;
}
