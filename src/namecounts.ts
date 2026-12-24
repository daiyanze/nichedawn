/**
 * How many extension names carry each word or run of words (terms.ts, grams), counted once a day into the D1 table
 * name_terms. The page of an extension shows it for the terms of its name; asking the database for it walks all 400,000
 * names, which takes most of a second and holds up every other query meanwhile. Only terms of two names or more have a
 * row: one that has none is in the name it was cut from and nowhere else. The row of the term '' says that the count was made.
 */
import { grams } from "./terms";

export const NAME_TERMS_SCHEMA = "CREATE TABLE IF NOT EXISTS name_terms (term TEXT PRIMARY KEY, names INTEGER, recent INTEGER) WITHOUT ROWID;";
/** Launched this many days ago or less counts as recent. */
export const RECENT_DAYS = 90;
export const recentSince = (now = Date.now()) => new Date(now - RECENT_DAYS * 864e5).toISOString().slice(0, 10);

export interface Named { id: string; name: string | null; created: string | null }
export interface NameCount { names: number; recent: number }

/** The extensions a page at a time, by id. */
export const NAMES_PER_PAGE = 20_000;
export const namesPageSql = (after: string, limit = NAMES_PER_PAGE) => `SELECT id, name, created FROM items WHERE id > '${after.replace(/[^a-p]/g, "")}' ORDER BY id LIMIT ${limit}`;

/** The terms that two names or more carry, with how many of those launched since `since`. */
export function countNames(items: Iterable<Named>, since: string): Map<string, NameCount> {
  const all = new Map<string, NameCount>();
  for (const x of items) {
    const late = (x.created ?? "") >= since ? 1 : 0;
    for (const t of grams(x.name)) {
      const c = all.get(t);
      if (c) { c.names++; c.recent += late; } else all.set(t, { names: 1, recent: late });
    }
  }
  for (const [t, c] of all) if (c.names < 2) all.delete(t);
  return all;
}

const lit = (s: string) => `'${s.replaceAll("'", "''")}'`;

/** SQL that makes the table hold these counts. `had` is what it holds now: only what changed is written, as a written row costs a thousand times a read one. */
export function nameCountsSql(counts: Map<string, NameCount>, had: Map<string, NameCount>): string {
  const put = [...counts].filter(([t, c]) => { const h = had.get(t); return !h || h.names !== c.names || h.recent !== c.recent; });
  const drop = [...had.keys()].filter((t) => t && !counts.has(t));
  const out = [NAME_TERMS_SCHEMA];
  for (let i = 0; i < put.length; i += 500)
    out.push(`INSERT OR REPLACE INTO name_terms (term, names, recent) VALUES ${put.slice(i, i + 500).map(([t, c]) => `(${lit(t)},${c.names},${c.recent})`).join(",")};`);
  for (let i = 0; i < drop.length; i += 500) out.push(`DELETE FROM name_terms WHERE term IN (${drop.slice(i, i + 500).map(lit).join(",")});`);
  // last: a half-written table does not pass for a count
  out.push("INSERT OR REPLACE INTO name_terms (term, names, recent) VALUES ('', 0, 0);");
  return out.join("\n");
}
