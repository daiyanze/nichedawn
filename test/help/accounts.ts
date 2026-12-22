// The accounts database for tests: the real migrations on an in-memory SQLite that answers like D1.
import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import type { AccountsDb } from "../../src/auth";

const DIR = "migrations/accounts";

export function accountsDb(migrated = true) {
  const d = new Database(":memory:");
  d.exec("PRAGMA foreign_keys = ON");
  if (migrated) for (const f of readdirSync(DIR).sort()) d.exec(readFileSync(`${DIR}/${f}`, "utf8"));
  const stmt = (sql: string, v: unknown[] = []) => ({
    bind: (...x: unknown[]) => stmt(sql, x),
    async all<T>() {
      const q = d.query(sql), before = d.query("SELECT total_changes() AS n").get() as { n: number };
      const results = q.all(...(v as string[])) as T[];
      const after = d.query("SELECT total_changes() AS n, last_insert_rowid() AS id").get() as { n: number; id: number };
      return { success: true, results, meta: { changes: after.n - before.n, last_row_id: after.id } };
    },
  });
  const db = {
    prepare: (sql: string) => stmt(sql),
    batch: (list: { all(): Promise<unknown> }[]) => Promise.all(list.map((s) => s.all())),
    exec: async (sql: string) => { d.exec(sql); },
  };
  return { db: db as unknown as AccountsDb, raw: d, rows: <T>(sql: string, ...v: string[]) => d.query(sql).all(...v) as T[] };
}
