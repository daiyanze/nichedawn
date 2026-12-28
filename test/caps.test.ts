// What nobody gets past in a day: the rows of all lists and pages together, checks and downloads, and the store pages read for everybody.
import { Database } from "bun:sqlite";
import { beforeEach, describe, expect, test } from "bun:test";
import { ITEMS_SCHEMA } from "../src/backfill";
import { LIMITS } from "../src/config";
import { FEATURES, internal, rowsIn } from "../src/features";
import type { Db } from "../src/items";
import { checkTerm } from "../src/live";
import type { AdminLimits, AdminUserPage, Caps, DayOver, Limits, Rules } from "../src/me";
import { capOf, limitOf, liveSpent, readRules } from "../src/rules";
import { STORES_SCHEMA } from "../src/stores";
import { makeToken } from "../src/tokens";
import type { Item } from "../src/types";
import { noTrial, site } from "./help/site";

const N = 300, id = (i: number) => [...String(i).padStart(32, "0")].map((c) => "abcdefghij"[Number(c)]).join("");
function scanDb(): Db {
  const sql = new Database(":memory:");
  sql.exec(ITEMS_SCHEMA);
  sql.exec(STORES_SCHEMA);
  const add = sql.query("INSERT INTO items (id, name, users, rating, ratings, category, created, updated, read) VALUES (?,?,?,?,?,?,?,?,?)");
  for (let i = 0; i < N; i++) add.run(id(i), `Word${i}`, i < 5 ? 5000 : 10, 4, 3, "tools", "2026-01-02", "2026-11-03", "2026-12-20");
  sql.exec("CREATE TABLE days (day TEXT); INSERT INTO days (day) VALUES ('2026-12-23')");
  return { prepare: (q) => ({ bind: (...v) => ({ all: async <T>() => ({ results: sql.query(q).all(...(v as string[])) as T[] }) }) }) };
}
let kept: Map<string, Response>;
beforeEach(() => {
  kept = new Map();
  (globalThis as { caches?: unknown }).caches = { default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, v: Response) => { kept.set(r.url, v); } } };
});

const caps = (over: Partial<Caps> = {}): Caps => ({ ...structuredClone(LIMITS.caps), ...over });
const rules = (c?: Caps, on = true): Rules => ({ on, features: Object.fromEntries(FEATURES.map((f) => [f, { visitor: null, member: null, pro: null } as Limits])) as Rules["features"], ...(c && { caps: c }), off: [] });
const ip = (a: string) => ({ headers: { "CF-Connecting-IP": a } });

async function start(c: Partial<Caps>, on = true) {
  const s = noTrial(site({ LOGIN: "try", DB: scanDb() })), boss = s.browser(), ann = s.browser(), bob = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  await bob.byCode("bob@x.test");
  const r = await boss.ask("/api/admin/limits", { body: rules(caps(c), on) });
  expect(r.status).toBe(200);
  const mcp = async (who: typeof ann, name: string, args = {}) => ((await who.json("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } })) as { result: { isError?: boolean; content: { text: string }[] } }).result;
  return { s, boss, ann, bob, out: s.browser(), mcp };
}
const all = (page: number) => `/api/board?kind=all&page=${page}`;

describe("rows a day", () => {
  test("every way to the lists and pages counts together; the answer that crosses the line still goes", async () => {
    const { s, ann, boss, mcp } = await start({ rows: { visitor: 120, pro: 200 }, network: 1000 });
    const first = await ann.ask(all(0));
    expect([first.status, first.headers.get("X-Rows"), ((await first.json()) as { rows: unknown[] }).rows.length]).toEqual([200, null, 25]);
    expect((await ann.ask(`/api/follow?i=${Array.from({ length: 50 }, (_, i) => id(i)).join(",")}`)).status).toBe(200);
    for (const page of [0, 1]) expect((await mcp(ann, "list_extensions", { page })).isError).toBeUndefined(); // 125 of 120
    for (const p of [all(1), `/api/item?id=${id(200)}`, "/api/items?q=word7", "/api/stores?term=x"]) {
      const r = await ann.ask(p), b = (await r.json()) as DayOver;
      expect([p, r.status, b.cap, b.rows, b.limit, b.pro]).toEqual([p, 429, true, true, 120, { limit: 200 }]);
    }
    expect((await mcp(ann, "find_extension", { query: "word9" })).content[0].text).toContain("120 extensions a day");
    // what is not made of rows goes on, and nobody stops an administrator
    expect((await ann.ask("/data/record.json")).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await boss.ask(all(i))).status).toBe(200);
    await s.settle();
    const who = s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'ann@x.test'")[0].id, p = await boss.json<AdminUserPage>(`/api/admin/user?id=${who}`);
    expect(p.rows).toEqual({ today: 125, limit: 120, month: 125, monthLimit: 15_000 });
    // set back to 0 by an administrator, it goes on
    await boss.ask("/api/admin/user-uses", { body: { id: who, feature: "all", n: 0 } });
    expect((await ann.ask(all(1))).status).toBe(200);
  });
  test("a page of a list is three trips to the accounts database, and rows that were refused count for nobody", async () => {
    const { s } = await start({ rows: { visitor: 20, pro: 200 }, network: 1000 }), real = s.env.ACCOUNTS!;
    const { token } = await makeToken(real, s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'ann@x.test'")[0]!.id, "x"), as = { headers: { Authorization: `Bearer ${token}`, "CF-Connecting-IP": "9.9.9.9" } };
    const trips: string[] = [], wrap = (q: string, b: object): object => ({ q, ...b, bind: (...v: unknown[]) => wrap(q, (b as { bind(...v: unknown[]): object }).bind(...v)), all: () => { trips.push(q); return (b as { all(): unknown }).all(); } });
    s.env.ACCOUNTS = { prepare: (q: string) => wrap(q, real.prepare(q)), batch: async (l: { all(): Promise<unknown> }[]) => { const n = trips.length; try { return await real.batch(l as never); } finally { trips.length = n; trips.push("batch"); } } } as never;
    await s.browser().ask(all(0), as); // the settings are fresh from here on
    await s.settle();
    s.rows("DELETE FROM feature_uses"); s.rows("DELETE FROM visitor_uses");
    trips.length = 0;
    expect((await s.browser().ask(all(0), as)).status).toBe(200);
    await s.settle();
    expect(trips.filter((q) => !q.includes("INTO traffic")).map((q) => q.slice(0, 6))).toEqual(["SELECT", "batch", "batch"]);
    const rows = () => [s.rows("SELECT n FROM feature_uses WHERE feature = 'rows'"), s.rows("SELECT n FROM visitor_uses WHERE feature = 'network'")], one = [[{ n: 25 }], [{ n: 25 }]];
    expect(rows()).toEqual(one);
    expect((await s.browser().ask(all(1), as)).status).toBe(429);
    expect(rows()).toEqual(one);
  });
  test("an answer kept for others counts for whoever gets it, and many at once pass by one answer each at most", async () => {
    const { ann, bob } = await start({ rows: { visitor: 50, pro: 200 }, network: 1000 });
    await ann.ask(all(0));
    const got = await Promise.all(Array.from({ length: 8 }, () => bob.ask(all(0))));
    expect(got.filter((r) => r.status === 200)).toHaveLength(2);
  });
  test("accounts without Pro behind one connection share a number; an AI app's own server is no such connection", async () => {
    const { ann, bob, mcp } = await start({ rows: { visitor: 50, pro: 200 }, network: 50 });
    for (const i of [0, 1]) expect((await ann.ask(all(i), ip("9.9.9.9"))).status).toBe(200);
    expect((await bob.ask(all(2), ip("9.9.9.9"))).status).toBe(429);
    expect((await mcp(bob, "find_extension", { query: "word9" })).isError).toBeUndefined();
    expect((await bob.ask(all(3), ip("8.8.8.8"))).status).toBe(200);
  });
  test("credits go on past the rows of a day without Pro, to those of Pro, and come back for a page that does not go out", async () => {
    const { s, ann, boss } = await start({ rows: { visitor: 30, pro: 100 }, network: 1000 });
    const r = rules(caps({ rows: { visitor: 30, pro: 100 }, network: 1000 }));
    r.features.lists = { visitor: 3, member: 3, pro: 3 };
    expect((await boss.ask("/api/admin/limits", { body: r })).status).toBe(200);
    s.rows("INSERT INTO credit_orders (id, user_id, at, credits, price, currency, state, paid, ends) SELECT 'a', id, 0, 9, 500, 'usd', 'paid', 1, 9999999999999 FROM user WHERE email = 'ann@x.test'");
    const spent = async () => { await s.settle(); return s.rows("SELECT 1 FROM credit_spends").length; };
    expect([(await ann.ask(all(0))).status, await spent()]).toEqual([200, 0]);
    expect([(await ann.ask(all(1))).status, await spent()]).toEqual([200, 0]); // 50 of 30
    expect([(await ann.ask(all(2))).status, await spent()]).toEqual([200, 0]); // past the rows, but still one of the day's three
    expect([(await ann.ask(all(3))).status, await spent()]).toEqual([200, 1]); // 100 of Pro's 100
    // what is no list ends where a day without Pro does
    expect([(await ann.ask("/api/items?q=word7")).status, await spent()]).toEqual([429, 1]);
    const over = await ann.ask(all(4)), b = (await over.json()) as DayOver;
    expect([over.status, b.rows, b.limit, b.credits, await spent()]).toEqual([429, true, 100, undefined, 1]);
    // without any left it says what they would do
    s.rows("DELETE FROM credit_orders");
    s.rows("INSERT INTO credit_orders (id, user_id, at, credits, price, currency, state, paid, ends) SELECT 'b', id, 0, 9, 500, 'usd', 'paid', 1, 9999999999999 FROM user WHERE email = 'boss@x.test'");
    s.rows("UPDATE feature_uses SET n = 1 WHERE feature = 'lists'");
    expect((await ann.ask(all(5))).status).toBe(429);
  });
  test("nobody is stopped while uses are only counted", async () => {
    const { ann } = await start({ rows: { visitor: 1, pro: 1 }, network: 1 }, false);
    for (let i = 0; i < 4; i++) expect((await ann.ask(all(i))).status).toBe(200);
  });
  test("the public summary: what search engines may list is never counted, the small ones are", async () => {
    const { out } = await start({ rows: { visitor: 3, pro: 200 } });
    const has = async (i: number) => (await (await out.ask(`/app/item?id=${id(i)}`, ip("7.7.7.7"))).text()).includes(`Word${i}`);
    const shell = await (await out.ask(`/app/item?id=${id(10)}`, ip("7.7.7.7"))).status;
    expect(shell).toBe(200);
    const spent = async () => (await out.ask("/api/items?q=word1", ip("7.7.7.7"))).status;
    for (const i of [0, 1, 2, 3, 4, 0, 1]) await has(i);
    expect(await spent()).toBe(200); // one counted so far: the big ones were not
    expect(await spent()).toBe(429);
  });
  test("a script that takes a day's share every day is stopped by the 30 days, also through MCP, until enough of them have passed", async () => {
    const { s, ann, mcp } = await start({ rows: { visitor: 120, pro: 200 }, month: { pro: 300 }, network: 1000 });
    const who = s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'ann@x.test'")[0].id, DAY = 86400_000, day = (ago: number) => new Date(Date.now() - ago * DAY).toISOString().slice(0, 10);
    // 31 days ago no longer counts
    for (const [ago, n] of [[31, 5000], [29, 40], [20, 120], [1, 120]]) s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, 'rows', ?)", who, day(ago), n as never);
    expect((await ann.ask(all(0))).status).toBe(200); // 280 of 300, then 330
    const r = await ann.ask(all(1)), b = (await r.json()) as DayOver;
    expect([r.status, b.cap, b.rows, b.month, b.limit, b.pro]).toEqual([429, true, true, true, 300, null]);
    // the 40 of 29 days ago leave tomorrow, and 290 are fewer than 300
    expect(new Date(b.resets).toISOString().slice(0, 10)).toBe(day(-1));
    expect((await mcp(ann, "find_extension", { query: "word9" })).content[0].text).toContain("300 extensions in 30 days");
    s.rows("UPDATE feature_uses SET n = 0 WHERE feature = 'rows' AND day = ?", day(20));
    expect((await ann.ask(all(1))).status).toBe(200);
  });
  test("rows are the things with an extension's id, however deep", () => {
    expect(rowsIn({ item: { id: id(1) }, siblings: [{ id: id(2) }, { id: id(3), deep: { x: [{ id: id(4) }] } }], history: [{ day: "2026-12-01" }], id: "x" })).toBe(4);
  });
});

test("the files nobody's page reads are closed, also under another spelling, and to an account; an administrator may look", async () => {
  const { ann, boss, out } = await start({});
  for (const p of ["/data/names/0.txt", "/data/sitemap.xml", "/data/index/wins.json", "/data/index/latest.csv", "/data/index/history.json", "/data/today.json", "/data/weekly.json", "/data/devs.json", "/data/index/replay.json", "/data/runs/2026-12-23/briefs.json", "/data/runs/2026-12-23/refresh.csv", "/data/runs/2026-12-23/evidence.json", "/data/runs/2026-12-23/mine.json", "/%64ata/names/0.txt", "/data/%6eames/0.txt", "/data//names/0.txt"]) {
    expect([p, internal(p), (await ann.ask(p)).status, (await out.ask(p)).ok]).toEqual([p, true, 404, false]);
  }
  expect((await boss.ask("/data/names/0.txt")).status).toBe(200);
  // what the pages and the browser extension read
  for (const p of ["/data/index/days.json", "/data/runs/2026-12-23/new.csv", "/data/export/terms.csv"])
    expect([p, (await ann.ask(p)).status]).toEqual([p, 200]);
});

test("checks and downloads end somewhere even where no limit is set", () => {
  const r = rules(caps({ check: 7, download: 2 })), ann = { person: { id: "a", name: "", email: "" }, via: "session" as const, pro: 1, cookies: [] };
  expect([limitOf(r, "check", ann), capOf(r, "check", ann), limitOf(r, "download", ann), limitOf(r, "lists", ann), capOf(r, "lists", ann)]).toEqual([7, 7, 2, null, null]);
  r.features.check.pro = 3;
  expect([limitOf(r, "check", ann), capOf(r, "check", ann)]).toEqual([3, 7]);
  expect(capOf(r, "check", { ...ann, person: { ...ann.person, role: "admin" } })).toBeNull();
});

test("files are part of no account until an administrator starts them", async () => {
  const s = site({ LOGIN: "try" }), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  const set = (member: number) => boss.ask("/api/admin/limits", { body: { on: true, features: { ...LIMITS.first, download: { visitor: 0, member, pro: member } }, ...(member && { off: [] }) } });
  expect([LIMITS.first.download, (await set(0)).status]).toEqual([{ visitor: 0, member: 0, pro: 1 }, 200]);
  for (const p of ["/data/export/terms.csv", "/data/index/terms.json", "/data/runs/2026-12-23/judged.csv", "/data/runs/2026-12-23/new.csv", "/data/runs/2026-12-23/report.csv"]) expect([p, (await ann.ask(p)).status, (await boss.ask(p)).status]).toEqual([p, 403, 403]);
  expect((await ann.ask("/data/index/payoff.json", { headers: { "Sec-Fetch-Mode": "navigate" } })).status).toBe(404);
  // what the pages read themselves stays
  expect((await ann.ask("/data/index/payoff.json")).status).toBe(200);
  await set(1);
  expect((await ann.ask("/data/export/terms.csv")).status).toBe(200);
});

test("the settings: kept when a page sends none, and what cannot be is refused", async () => {
  const { boss } = await start({ live: 77 });
  await boss.ask("/api/admin/limits", { body: rules() });
  const p = await boss.json<AdminLimits>("/api/admin/limits");
  expect([p.caps.live, p.rules.caps?.live]).toEqual([77, 77]);
  for (const c of [{ live: 0 }, { check: 1.5 }, { rows: { visitor: 9, pro: 5 } }, { month: { pro: 1000 } }, { terms: { visitor: 9, pro: 5, network: 99 } }, { network: 1 }]) expect(typeof readRules(rules(caps(c)))).toBe("string");
});

test("login codes for everybody stop at the number that is set, also while uses are only counted", async () => {
  const { s, boss } = await start({});
  const sent = (await boss.json<AdminLimits>("/api/admin/limits")).codes, set = (codes: number) => boss.ask("/api/admin/limits", { body: { ...rules(caps({ codes })), on: false } });
  const code = async (email: string) => (await s.browser().ask("/api/auth/code", { body: { email } })).status;
  expect((await set(sent + 1)).status).toBe(200);
  expect([await code("new1@x.test"), await code("new2@x.test")]).toEqual([200, 429]);
  await set(sent + 2);
  expect(await code("new2@x.test")).toBe(200);
  expect((await boss.json<AdminLimits>("/api/admin/limits")).codes).toBe(sent + 2);
  // a page from before there was this setting
  const { codes: _, ...old } = LIMITS.caps;
  expect(readRules({ ...rules(), caps: old })).toMatchObject({ caps: { codes: LIMITS.caps.codes } });
});

describe("store pages for everybody", () => {
  const item = (i: number): Item => ({ id: id(i), name: "tab sorter", users: 5, created: 1_790_000_000, updated: 1_790_000_000 }) as Item;
  test("once they are read, a check answers from the scan and says so; one that wanted none does not", async () => {
    const at = { now: 1_798_000_000, detail: async () => { throw new Error("the store must not be asked"); }, spent: true };
    const old = { id: id(1), words: "tab sorter", item: { ...item(1), read: "2026-01-01" } }, fresh = { ...old, item: { ...item(1), read: "2026-12-23" } };
    const a = await checkTerm("tab sorter", { ...at, names: async () => ({ day: "2026-12-23", rows: [old] }) });
    expect([a.capped, a.read, a.counted]).toEqual([true, 0, 1]);
    expect((await checkTerm("tab sorter", { ...at, names: async () => ({ day: "2026-12-23", rows: [fresh] }) })).capped).toBeUndefined();
  });
  test("the day's reads are added up from the counts, and yesterday's are not", async () => {
    const { s } = await start({ live: 10 }, false), hour = Math.floor(Date.now() / 86400_000) * 24, put = (h: number, n: number) => s.rows(`INSERT INTO traffic (hour, what, n) VALUES (${h}, 'live', ${n})`);
    put(hour - 1, 50);
    put(hour, 9);
    expect(await liveSpent(s.env)).toBe(false);
    put(hour + 1, 1);
    expect(await liveSpent(s.env)).toBe(true);
  });
});
