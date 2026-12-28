// The load test: asks only its own Worker, never the real databases, and its count of what went wrong is right. No network.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { allowed, capacity, enough, fine, report, run, share, type Step } from "../scripts/load";
import { ITEMS_SCHEMA } from "../src/backfill";
import type { Db } from "../src/items";
import worker, { metered, seed, type LoadEnv } from "../src/load";
import { accountsDb } from "./help/accounts";

const KEY = "k".repeat(64), AT = "http://localhost:1";
function scanDb(): Db {
  const sql = new Database(":memory:");
  sql.exec(ITEMS_SCHEMA);
  const add = sql.query("INSERT INTO items (id, name, users, category, created, updated, read) VALUES (?,?,?,'tools','2026-01-02','2026-11-03','2026-12-20')");
  for (let i = 0; i < 60; i++) add.run([...String(i).padStart(32, "0")].map((c) => "abcdefghij"[Number(c)]).join(""), `Word${i}`, 10);
  sql.exec("CREATE TABLE days (day TEXT); INSERT INTO days (day) VALUES ('2026-12-23')");
  return { prepare: (q) => ({ bind: (...v) => ({ all: async <T>() => ({ results: sql.query(q).all(...(v as string[])) as T[] }) }) }), batch: (l: { all(): unknown }[]) => Promise.all(l.map((s) => s.all())) } as Db;
}
function start() {
  const a = accountsDb(), waits: Promise<unknown>[] = [];
  (globalThis as { caches?: unknown }).caches = { default: { match: async () => undefined, put: async () => {} } };
  const env = { LOAD_KEY: KEY, LOGIN: "try", AUTH_SECRET: "s".repeat(40), ACCOUNTS: a.db, DB: scanDb(), ASSETS: { fetch: async () => Response.json({}) } } as unknown as LoadEnv;
  const ask = (r: Request) => worker.fetch(r, env, { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as unknown as ExecutionContext);
  return { ...a, env, ask };
}
const quiet = { say: () => {}, people: 3, seconds: 0.2, steps: [4], pause: 20 };

test("the real site's databases, staging's accounts and any key are not in load.jsonc", async () => {
  const config = async (f: string) => (await import(`../${f}`)).default as Record<string, any>, load = await config("load.jsonc"), real = await config("wrangler.jsonc"), staging = await config("staging.jsonc");
  const names = (c: any) => c.d1_databases.map((d: any) => d.database_name);
  for (const n of names(load)) expect(names(real)).not.toContain(n);
  expect(load.d1_databases.find((d: any) => d.binding === "ACCOUNTS").database_name).not.toBe(names(staging)[1]);
  expect([load.name === real.name, load.name === staging.name, load.triggers, load.send_email]).toEqual([false, false, undefined, undefined]);
});
test("a run asks nobody else", async () => {
  for (const [a, ok] of [["https://nichedawn-load.x.workers.dev", true], ["http://localhost:8787", true], ["https://nichedawn.com", false], ["https://nichedawn.x.workers.dev", false], ["https://nichedawn-staging.x.workers.dev", false], ["https://nichedawn-load.evil.test", false]] as const) expect([a, allowed(a)]).toEqual([a, ok]);
  await expect(run("https://nichedawn.com", KEY)).rejects.toThrow("own Worker");
});
test("nothing answers without the key", async () => {
  const s = start();
  for (const h of [{}, { "X-Load-Key": "x" }] as Record<string, string>[]) expect((await s.ask(new Request(`${AT}/load/counts`, { headers: h }))).status).toBe(403);
  s.env.LOAD_KEY = undefined;
  expect((await s.ask(new Request(`${AT}/load/counts`, { headers: { "X-Load-Key": "" } }))).status).toBe(403);
});
test("a database with real people in it is left alone, and the scan's is only read", async () => {
  const s = start();
  s.rows(`INSERT INTO user (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ('a', 'A', 'a@x.test', 1, '', '')`);
  await expect(seed(s.env.ACCOUNTS!, 1)).rejects.toThrow("real people");
  expect(() => metered(scanDb(), "scan", true).prepare("DELETE FROM items")).toThrow("only reads");
});
test("a run counts each use and each credit once", async () => {
  const s = start(), { items, results } = await run(AT, KEY, { ...quiet, fetch: s.ask, only: ["record", "credits", "lists", "search"] });
  expect(items).toBe(60);
  for (const r of results) {
    const [x] = r.steps;
    expect([r.name, x.failed, x.drift, x.ok > 0, x.accounts.n > 0]).toEqual([r.name, {}, 0, true, true]);
  }
  expect(results[2].steps[0].scan.n).toBeGreaterThan(0);
}, 60_000);
test("uses the database could not count show as counted wrong", async () => {
  const s = start(), db = s.env.ACCOUNTS as unknown as { prepare(q: string): { bind(...v: unknown[]): unknown } }, was = db.prepare;
  let n = 0;
  db.prepare = (q) => { if (/INSERT INTO feature_uses[\s\S]*n = n \+ excluded/.test(q) && ++n > 20) return { bind: () => ({ all: async () => { throw new Error("D1 DB is overloaded."); } }) }; return was(q); };
  const { results: [r] } = await run(AT, KEY, { ...quiet, fetch: s.ask, only: ["record"] });
  expect(r.steps[0].drift).toBeLessThan(0);
  expect(Object.keys(r.steps[0].errors)).toEqual(["accounts: D1 DB is overloaded."]);
  expect(r.steps[0].drift + r.steps[0].ok).toBeLessThanOrEqual(20);
}, 60_000);
test("where it is fine, where it stops, and the report", () => {
  const part = { n: 1, ran: 1, waited: 2, failed: 0 }, step = (o: Partial<Step>): Step => ({ clients: 1, seconds: 10, ok: 1000, failed: {}, p50: 5, p95: 50, drift: 0, accounts: part, scan: part, errors: {}, ...o });
  expect([step({}), step({ p95: 1001 }), step({ failed: { 503: 2 } }), step({ drift: -2 }), step({ ok: 0 })].map((s) => fine(s, step({})))).toEqual([true, false, false, false, false]);
  expect([fine(step({ p95: 1500 }), step({ p95: 800 })), fine(step({ p95: 1700 }), step({ p95: 800 }))]).toEqual([true, false]);
  expect([step({ p95: 4000 }), step({ p95: 5001 }), step({ failed: { 0: 60 } })].map(enough)).toEqual([false, true, true]);
  const r = { name: "lists", says: "Lists", steps: [step({}), step({ clients: 4, ok: 3000 }), step({ clients: 16, ok: 5000, p95: 2000 }), step({ clients: 32, ok: 4000 })] };
  expect(capacity(r)).toEqual({ fine: 300, most: 500 });
  expect(report([r], 9, "now")).toContain("| Lists | 300 | 500 | 3,000 | 10,800,000 |");
  expect([share([1, 2, 3, 4], 0.5), share([1, 2, 3, 4], 0.95), share([], 0.5)]).toEqual([2, 4, 0]);
});
