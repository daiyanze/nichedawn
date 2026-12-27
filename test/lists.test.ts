// The lists the Worker hands out a page at a time: what a page holds, that no address gets more, and that each page is a use that credits pay for.
import { Database } from "bun:sqlite";
import { beforeEach, expect, test } from "bun:test";
import { ITEMS_SCHEMA } from "../src/backfill";
import { LIMITS, LIST } from "../src/config";
import { internal } from "../src/features";
import type { Db } from "../src/items";
import { devRow, devsPage, signalsPage, weekPage, type AlertsAnswer, type DevAnswer, type DevsAnswer, type PortInsAnswer, type PortsAnswer, type SignalsAnswer } from "../src/lists";
import type { DayOver } from "../src/me";
import type { Signals } from "../src/signals";
import { STORES_SCHEMA } from "../src/stores";
import { todayPage, TODAY, type Today } from "../src/today";
import { site } from "./help/site";

const id = (i: number) => [...String(i).padStart(32, "0")].map((c) => "abcdefghij"[Number(c)]).join(""), N = 130;
const item = (i: number) => ({ id: id(i), name: `Thing ${i}`, users: i, created: 1 });
const DEVS = Array.from({ length: N }, (_, i) => ({ id: `u${i}`, name: i ? `Maker ${i}` : null, recent: N - i, bulk: i < 4, n: 2 + i, most: i, items: [item(i), item(i + 500)] }));
const ask = (q: string) => new URLSearchParams(q);

test("publishers: a page in the order the build wrote, sorted and filtered over all of them, without their extensions", async () => {
  const rows = DEVS.map(devRow), a = await devsPage(rows, ask(""));
  expect([a.total, a.matched, a.bulk, a.page, a.rows.length, a.rows[0].id]).toEqual([N, N, 4, 0, LIST.rows, "u0"]);
  expect(JSON.stringify(a)).not.toContain(id(0));
  expect(a.facets).toEqual({ bulk: [["no", N - 4], ["yes", 4]] });
  expect((await devsPage(rows, ask("page=5"))).rows.map((r) => r.id)).toEqual(DEVS.slice(125).map((d) => d.id));
  // past the end is the last page, and no address makes a page longer
  expect([(await devsPage(rows, ask("page=99&size=5000"))).page, (await devsPage(rows, ask("size=5000&page=-3"))).rows.length]).toEqual([5, LIST.rows]);
  expect((await devsPage(rows, ask("order=users&dir=desc"))).rows[0].id).toBe("u129");
  expect((await devsPage(rows, ask("f.bulk=yes&f.items=4..&order=constructor"))).rows.map((r) => r.id)).toEqual(["u2", "u3"]);
});

test("warning signs, the week and Today: only the part that is asked for, and how many each has", async () => {
  const s = (i: number, before: string | number | null, after: string | number | null) => ({ id: id(i), name: `S${i}`, users: i, category: "productivity/social_tools", updated: null, day: "2026-12-01", before, after });
  const all = { day: "2026-12-21", drop: Array.from({ length: 60 }, (_, i) => s(i, 100 + i, 50)), perms: [], owner: [], rating: [s(1, 4.5, 4.2), s(2, 4.5, 3)], stale: [], mv2: [] } as unknown as Signals;
  const d = await signalsPage(all, ask("kind=drop&order=lost&dir=desc&f.category=social tools"));
  expect([d.kind, d.rows.length, d.matched, d.rows[0].name, d.counts.rating]).toEqual(["drop", LIST.rows, 60, "S59", 2]);
  expect((await signalsPage(all, ask("kind=rating"))).rows.map((r) => r.name)).toEqual(["S2", "S1"]);
  expect((await signalsPage(all, ask("kind=all"))).kind).toBe("drop");
  const w = await weekPage({ from: "a", to: "b", days: 7, new_extensions: 1, delisted: 2, terms: [], heating: [{ term: "x", from: 1, to: 3, gain: 2, days: 2 }], openings: [{ day: "2026-12-01", kind: "stale", term: "y", text: "" }] }, ask("topic=heating"));
  expect([w.counts, w.rows.length, "openings" in w]).toEqual([{ terms: 0, heating: 1, openings: 1 }, 1, false]);
  const t = todayPage({ day: "", n90: 1, hit: 1, platforms: [], rising: Array.from({ length: 40 }, (_, i) => ({ ...item(i), hosts: i % 2 ? ["gmail"] : [] })), open: [], up: [], down: [], compared: 0 } as unknown as Today, "gmail");
  expect([t.counts, t.rising.length, t.rising[0].id]).toEqual([{ rising: 20, open: 0 }, TODAY.shown, id(1)]);
});

const PORTS = 120;
let kept: Map<string, Response>;
beforeEach(() => {
  kept = new Map();
  (globalThis as { caches?: unknown }).caches = { default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, v: Response) => { kept.set(r.url, v); } } };
});
async function start() {
  const sql = new Database(":memory:"), asked: string[] = [];
  sql.exec(ITEMS_SCHEMA); sql.exec(STORES_SCHEMA); sql.exec("CREATE TABLE IF NOT EXISTS days (day TEXT)");
  for (let i = 0; i < N; i++) sql.query("INSERT INTO items (id, name, users, category, created, updated, read, publisher) VALUES (?,?,?,?,?,?,?,?)").run(id(i), `Old ${i}`, 20_000 + i, "tools", "2020-01-02", "2024-11-03", "2026-12-20", "u1");
  for (let i = 0; i < PORTS; i++) sql.query("INSERT INTO term_stores (day, term, store, n, chrome_users, open) VALUES ('2026-12-20', ?, 'firefox', 0, ?, 1)").run(`word n${i}`, 5000 - i);
  for (let i = 0; i < 70; i++) sql.query("INSERT INTO port_items (day, id, slug, name, summary, users, way) VALUES ('2026-12-21', ?, 's', ?, '', ?, 'same')").run(String(i), `Fox ${i}`, 9000 - i);
  const DB: Db = { prepare: (q) => ({ bind: (...v) => ({ all: async <T>() => { asked.push(q); return { results: sql.query(q).all(...(v as string[])) as T[] }; } }) }) };
  const files: Record<string, unknown> = { "/data/devs.json": DEVS, "/data/feed.json": Array.from({ length: 70 }, (_, i) => ({ day: "2026-12-20", kind: "stale", term: `t${i}`, text: "", id: id(i) })) };
  const ASSETS = { fetch: async (r: Request) => { const f = files[new URL(r.url).pathname]; return f === undefined ? new Response("<html>", { headers: { "Content-Type": "text/html" } }) : Response.json(f); } } as unknown as Fetcher;
  const s = site({ LOGIN: "try", DB, ASSETS }), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test"); await ann.byCode("ann@x.test");
  expect((await boss.ask("/api/admin/limits", { body: { on: true, features: LIMITS.first, caps: LIMITS.caps } })).status).toBe(200);
  const used = async (f: string) => { await s.settle(); return s.rows<{ n: number }>(`SELECT n FROM feature_uses WHERE feature = '${f}' AND user_id = (SELECT id FROM user WHERE email = 'ann@x.test')`)[0]?.n ?? 0; };
  return { s, boss, ann, asked, used };
}

test("each list gives one page to whoever asks, counts its rows or its terms, and the files behind it are closed", async () => {
  const { ann, asked, used } = await start();
  const d = await ann.json<DevAnswer>("/api/dev?id=u1&size=500");
  expect([d.name, d.total, d.n, d.rows.length, await used("rows")]).toEqual(["Maker 1", N, N, 25, 25]);
  const n = asked.length, sig = await ann.json<SignalsAnswer>("/api/signals?kind=stale"), after = asked.length;
  expect([sig.total, sig.rows.length, after > n, await used("rows")]).toEqual([N, 25, true, 50]);
  // another page is made from the list that is kept: the database is not asked again
  expect((await ann.json<SignalsAnswer>("/api/signals?kind=stale&page=5")).rows).toHaveLength(5);
  expect([asked.length, await used("rows"), await used("signals")]).toEqual([after, 55, 2]);
  const p = await ann.json<PortsAnswer>("/api/ports?page=1&size=500");
  expect([p.total, p.day, p.rows.length, p.rows[0].term, await used("ports")]).toEqual([PORTS, "2026-12-20", 25, "word n25", 1]);
  // the other way is a list of its own, and a use as well
  const c = await ann.json<PortInsAnswer>("/api/ports?to=chrome&page=2");
  expect([c.total, c.day, c.rows.length, c.rows[0].name, await used("ports")]).toEqual([70, "2026-12-21", 20, "Fox 50", 2]);
  expect((await ann.json<DevsAnswer>("/api/devs")).rows).toHaveLength(LIST.rows);
  expect(await used("publisher")).toBe(2);
  expect((await ann.json<AlertsAnswer>("/api/alerts?page=2")).rows).toHaveLength(20);
  for (const f of ["/data/devs.json", "/data/today.json", "/data/weekly.json", "/data/index/replay.json"]) expect([f, internal(f), (await ann.ask(f)).status]).toEqual([f, true, 404]);
  expect((await ann.ask("/data/feed.json")).status).toBe(403);
});

test("AI apps get the same pages, whatever size they ask for", async () => {
  const { ann } = await start(), call = async (name: string, args: object) => JSON.parse(((await ann.json("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } })) as { result: { content: { text: string }[] } }).result.content[0].text) as { rows: unknown[]; total: number };
  for (const [name, args, rows, total] of [["get_other_stores", { page: 4, size: 900 }, 20, PORTS], ["get_other_stores", { to: "chrome", size: 900 }, 25, 70], ["get_alerts", { size: 900, limit: 900 }, 25, 70], ["list_extensions", { size: 900 }, 25, N]] as const) { const a = await call(name, args); expect([name, a.rows.length, a.total]).toEqual([name, rows, total]); }
});

test("in every list a page, an order and a filter are a use; after the day's each takes credits, and without any it says so", async () => {
  const { s, boss, ann, used } = await start(), few = (f: "signals" | "publisher") => ({ ...LIMITS.first[f], visitor: LIMITS.first[f].member });
  await boss.ask("/api/admin/limits", { body: { on: true, features: { ...LIMITS.first, signals: few("signals"), publisher: few("publisher") } } });
  await boss.ask("/api/admin/user-trial", { body: { id: s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'ann@x.test'")[0].id, days: 0 } });
  s.rows("INSERT INTO credit_orders (id, user_id, at, credits, price, currency, state, paid, ends) SELECT 'a', id, 0, 2, 500, 'usd', 'paid', 1, 9999999999999 FROM user WHERE email = 'ann@x.test'");
  const spent = async (f: string) => { await s.settle(); return s.rows(`SELECT 1 FROM credit_spends WHERE feature = '${f}'`).length; };
  for (const [f, at] of [["signals", "/api/signals?kind=stale"], ["publisher", "/api/devs?"]] as const) {
    const n = LIMITS.first[f].member!;
    s.rows("DELETE FROM feature_uses WHERE feature IN ('rows', 'network')"); s.rows("DELETE FROM visitor_uses");
    for (let i = 0; i < n; i++) expect([f, i, (await ann.ask(`${at}&${["page=1", "order=name&dir=asc", "f.name=1", "page=2"][i % 4]}`)).status]).toEqual([f, i, 200]);
    expect([await used(f), await spent(f)]).toEqual([n, 0]);
    expect([(await ann.ask(`${at}&page=1`)).status, await spent(f)]).toEqual([200, 1]);
  }
  const no = await ann.ask("/api/signals?kind=stale"), b = (await no.json()) as DayOver;
  expect([no.status, b.feature, b.limit, b.cap, b.pro]).toEqual([429, "signals", LIMITS.first.signals.member!, undefined, { limit: 300 }]);
});
