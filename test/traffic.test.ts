import { describe, expect, test } from "bun:test";
import worker from "../src/index";
import { alarm } from "../src/alarm";
import type { Db } from "../src/items";
import type { AdminMonitor } from "../src/me";
import { gathered, monitor, plain, slowest, sweepTraffic, hourAlarm } from "../src/traffic";
import { accountsDb } from "./help/accounts";
import { site } from "./help/site";

const counts = (s: { rows: <T>(sql: string) => T[] }) => Object.fromEntries(s.rows<{ what: string; n: number }>("SELECT what, sum(n) AS n FROM traffic GROUP BY what").map((r) => [r.what, r.n]));
/** An answer's own work, then the write it put off. */
const settle = async (s: ReturnType<typeof site>) => { for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 5)); await s.settle(); } };

describe("counting", () => {
  test("with login off too: requests, the limit, and nobody's address", async () => {
    const s = site({ LOGIN: "off", LIMIT_API: { limit: async () => ({ success: false }) } }), b = s.browser();
    await b.ask("/app/terms");
    expect((await b.ask("/api/board?kind=new")).status).toBe(429);
    await settle(s);
    expect(counts(s)).toEqual({ all: 2, limited: 1 });
  });
  test("a code that was mailed counts as a mail", async () => {
    const s = site(), b = s.browser();
    await b.byCode("a@x.test");
    await settle(s);
    expect(counts(s).mail).toBe(1);
  });
  test("queries of the scan's database: how many, how long, how many rows", async () => {
    const DB = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [], meta: { duration: 7.4, rows_read: 120 } }) }) }) } as unknown as Db;
    const s = site({ DB }), b = s.browser();
    await b.byCode("boss@x.test");
    await b.ask("/api/admin/pipeline");
    await settle(s);
    expect(counts(s)).toMatchObject({ db: 4, dbms: 28, "db<10": 4, rows: 480 });
  });
  test("queries asked for at the same moment are one trip; where a table is missing the others still answer", async () => {
    const trips: string[][] = [], bound = (sql: string) => ({ sql, all: async () => { trips.push([sql]); if (sql.includes("nowhere")) throw new Error("D1_ERROR: no such table: nowhere"); return { results: [sql] }; } });
    const db = { batch: async (l: { sql: string }[]) => { trips.push(l.map((x) => x.sql)); const bad = l.find((x) => x.sql.includes("nowhere")); if (bad) throw new Error("D1_ERROR: no such table: nowhere"); if (l.some((x) => x.sql.includes("busy"))) throw new Error("overloaded"); return l.map((x) => ({ results: [x.sql] })); } } as unknown as Db;
    const ask = gathered(db), get = (sql: string) => ask(sql, bound(sql) as never).then((r) => r.results[0], (e: Error) => e.message);
    expect(await Promise.all([get("SELECT 1"), get("SELECT 2"), get("DELETE 3")])).toEqual(["SELECT 1", "SELECT 2", "DELETE 3"]);
    expect(trips.splice(0)).toEqual([["DELETE 3"], ["SELECT 1", "SELECT 2"]]);
    expect(await get("SELECT 4")).toBe("SELECT 4");
    expect(trips.splice(0)).toEqual([["SELECT 4"]]);
    expect(await Promise.all([get("SELECT 5"), get("SELECT nowhere")])).toEqual(["SELECT 5", "D1_ERROR: no such table: nowhere"]);
    trips.length = 0;
    // a busy database is not asked once more for each of them
    expect(await Promise.all([get("SELECT 6"), get("SELECT busy")])).toEqual(["overloaded", "overloaded"]);
    expect(trips).toHaveLength(1);
  });
  test("an answer of 500 and up, or one that throws, is an error with its reason; the answer itself is untouched", async () => {
    const s = site({ LOGIN: "off" }), b = s.browser();
    const r = await b.ask("/api/items?q=secret");
    expect([r.status, ((await r.json()) as { error: string }).error]).toEqual([503, "The extension database is not connected."]);
    const broken = { ...s.env, ASSETS: { fetch: async () => { throw new Error("no assets for ann@x.test"); } } as unknown as Fetcher }, waits: Promise<unknown>[] = [];
    await expect(worker.fetch(new Request("https://x.test/app/terms?t=1"), broken, { waitUntil: (p: Promise<unknown>) => waits.push(p) } as unknown as ExecutionContext)).rejects.toThrow("no assets");
    await Promise.all(waits);
    await settle(s);
    expect(counts(s)).toMatchObject({ all: 2, error: 2 });
    expect(s.rows("SELECT path, message, n FROM errors ORDER BY path")).toEqual([{ path: "/api/items", message: "The extension database is not connected.", n: 1 }, { path: "/app/terms", message: "no assets for …", n: 1 }]);
  });
  test("a table that is not there breaks nothing", async () => {
    const s = site({ LOGIN: "off", ACCOUNTS: accountsDb(false).db });
    expect((await s.browser().ask("/app/terms")).status).toBe(200);
    await settle(s);
  });
});

test("an error's words lose what belongs to one request", () => {
  expect(plain("no page  for abcdefghijklmnopabcdefghijklmnop")).toBe("no page for …");
  expect(plain("token nd_a1b2c3d4e5f6a7b8c9d0 refused")).toBe("token … refused");
  expect(plain("")).toBe("Unknown error");
  expect(plain("x ".repeat(300)).length).toBeLessThanOrEqual(160);
});

describe("reading it back", () => {
  const NOW = Date.parse("2026-12-22T08:30:00Z"), H = Math.floor(NOW / 3600_000);
  const filled = (rows: [ago: number, what: string, n: number][]) => {
    const a = accountsDb();
    for (const [ago, what, n] of rows) a.raw.query("INSERT INTO traffic VALUES (?, ?, ?)").run(H - ago, what, n);
    return { ...a, env: { ACCOUNTS: a.db } };
  };
  test("a day by the hour, a week by six, a month by the day; nothing outside the range", async () => {
    const { env, raw } = filled([[0, "all", 5], [23, "all", 7], [24, "all", 100], [0, "error", 1], [0, "db", 100], [0, "dbms", 900], [0, "db<10", 99], [0, "db<250", 1], [1, "store", 1], [2, "store", 9]]);
    raw.query("INSERT INTO errors VALUES ('2026-12-22', '/api/x', 'down', 3, ?), ('2026-12-20', '/api/x', 'old', 1, ?)").run(NOW - 1000, NOW - 2 * 86400_000);
    const day = await monitor(env, "24h", NOW);
    expect([day.points.length, day.requests, day.points[0].requests, day.points[23].requests, day.store]).toEqual([24, 12, 7, 5, 1]);
    expect(day.db).toEqual({ ms: 9, slow: 10 });
    expect(day.faults.map((f) => f.message)).toEqual(["down"]);
    const week = await monitor(env, "7d", NOW);
    expect([week.points.length, week.requests, week.faults.length]).toEqual([28, 112, 2]);
    expect((await monitor(env, "30d", NOW)).points).toHaveLength(30);
  });
  test("the month's allowance starts with the month, the fullest first", async () => {
    const { env } = filled([[1, "all", 1e6], [24 * 25, "all", 9e6], [1, "mail", 2700]]);
    expect((await monitor(env, "24h", NOW)).quotas.map((q) => [q.id, q.used])).toEqual([["mail", 2700], ["requests", 1e6], ["size", 0], ["rows", 0]]);
  });
  test("past the last step there is no figure for the slowest", () => {
    expect(slowest([{ hour: 1, what: "db", n: 10 }, { hour: 1, what: "db<more", n: 10 }])).toBeNull();
    expect(slowest([])).toBeNull();
  });
  test("old counts go", async () => {
    const { db, rows } = filled([[0, "all", 1], [24 * 91, "all", 1]]);
    await sweepTraffic(db, NOW);
    expect(rows("SELECT * FROM traffic")).toHaveLength(1);
  });
  test("the alarm: more than one in a hundred failed, from a few on, or an allowance nearly used", () => {
    const m = (over: Partial<AdminMonitor>) => ({ requests: 1000, errors: 0, faults: [{ path: "/api/x", message: "down", n: 1, last: 1 }], quotas: [], ...over }) as unknown as AdminMonitor;
    expect(alarm(m({ errors: 5 }))).toBeNull();
    expect(alarm(m({ requests: 100, errors: 19 }))).toBeNull();
    expect(alarm(m({ errors: 21 }))).toMatchObject({ title: "Many requests fail", text: "21 of 1000 requests failed in the last 24 hours, most recently: down (/api/x)." });
    expect(alarm(m({ quotas: [{ id: "mail", used: 2400, of: 3000 }] }))).toMatchObject({ title: "A plan's limit is close", text: "This month's mails are at 80% of what the plan includes." });
  });
  test("the daily check sends it", async () => {
    const s = site({ ALERT_EMAIL_TO: "b@x.test" }), waits: Promise<unknown>[] = [];
    s.rows(`INSERT INTO traffic VALUES (${Math.floor(Date.now() / 3600_000)}, 'all', 100), (${Math.floor(Date.now() / 3600_000)}, 'error', 50)`);
    await worker.scheduled({} as ScheduledController, s.env, { waitUntil: (p: Promise<unknown>) => { waits.push(p); } } as unknown as ExecutionContext);
    await Promise.all(waits);
    expect(s.mails.map((m) => m.subject).join()).toContain("Many requests fail");
  });
  test("a bad hour is told as it ends, and not again while it goes on", async () => {
    const { env, raw } = filled([[1, "all", 100], [1, "error", 50], [2, "all", 100], [2, "error", 1]]);
    raw.query("INSERT INTO errors VALUES ('2026-12-22', '/api/x', 'down', 50, ?)").run(NOW - 3600_000);
    expect(await hourAlarm(env.ACCOUNTS, NOW)).toMatchObject({ text: "50 of 100 requests failed in the last hour, most recently: down (/api/x)." });
    expect(await hourAlarm(env.ACCOUNTS, NOW + 3600_000)).toBeNull();
    raw.query("INSERT INTO traffic VALUES (?, 'all', 90), (?, 'error', 60)").run(H, H);
    expect(await hourAlarm(env.ACCOUNTS, NOW + 3600_000)).toBeNull();
  });
  test("only an administrator reads it", async () => {
    const s = site(), boss = s.browser(), ann = s.browser();
    await boss.byCode("boss@x.test");
    await ann.byCode("ann@x.test");
    expect((await ann.ask("/api/admin/monitor")).status).toBe(403);
    expect((await boss.json<AdminMonitor>("/api/admin/monitor?range=toString")).range).toBe("24h");
  });
});
