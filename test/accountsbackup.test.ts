// The copy of the accounts database: it has to go back in whole, and a run's public log says nothing of what is in it.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { harmless, restore } from "../scripts/accounts-backup";

/** What `wrangler d1 export` writes, made from the real migrations. */
function exported(): string {
  const db = new Database(":memory:"), dir = "migrations/accounts";
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(`${dir}/${f}`, "utf8"));
  db.exec("CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY, name TEXT)");
  const made = db.query<{ sql: string }, []>("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type = 'index'").all().map((x) => `${x.sql};`);
  return ["PRAGMA defer_foreign_keys=TRUE;", ...made, `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ('u1', 'Ann', 'ann@x.test', 1, '2026-12-01', '2026-12-01');`].join("\n");
}

test("a whole copy says how many rows it has; one that was cut off, or lacks a table, is refused", () => {
  const sql = exported();
  expect(restore(sql)).toMatchObject({ user: 1, pro_orders: 0, d1_migrations: 0 });
  expect(() => restore(sql.slice(0, sql.length - 40))).toThrow();
  expect(() => restore(sql.replaceAll("pro_orders", "something"))).toThrow("lacks pro_orders");
});

test("what goes into the log has no links, addresses or values", () =>
  expect(harmless(`near "Ann": INSERT 'secret' ann@x.test https://r2.test/a?sig=1 failed`)).toBe("near …: INSERT … … … failed"));
