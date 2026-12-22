/** Matches terms with a store's extensions in an SQLite in memory: the same work on D1 is refused as too heavy, and slows the site. */
import { Database } from "bun:sqlite";
import { PORT } from "../src/config";
import { matchSql, STORES_SCHEMA, type Match, type MatchItem, type StoreName } from "../src/stores";

export function matchTerms(store: StoreName, items: MatchItem[], terms: string[]): Match[] {
  const db = new Database(":memory:");
  db.exec(STORES_SCHEMA);
  const add = db.prepare("INSERT INTO store_items (store, id, slug, name, users, created, nt, st) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  db.transaction(() => { for (const x of items) add.run(store, x.id, x.slug, x.name, x.users, x.created, x.nt, x.st); })();
  const out: Match[] = [];
  for (let i = 0; i < terms.length; i += PORT.termsPerQuery)
    out.push(...(db.query(matchSql(store, terms.slice(i, i + PORT.termsPerQuery))).all() as Match[]));
  db.close();
  return out;
}
