// What only Firefox has: which Firefox extensions pass for missing on Chrome, the list in D1, and its page.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import type { Page } from "../src/amo";
import { PORT_IN, PORT_SET } from "../src/config";
import type { Db } from "../src/items";
import { portInsPage } from "../src/lists";
import type { AdminPorts, PortCounts, PortSet } from "../src/me";
import { chromePageSql, PORT_ITEMS_SCHEMA, portIns, portItems, portItemsSql, portWay, readPortIns, type ChromeItem, type FirefoxItem } from "../src/portins";
import { ITEMS_SCHEMA } from "../src/backfill";
import { bigOnFirefox } from "../scripts/portins";
import { readPortSet } from "../src/portset";
import { STORES_SCHEMA } from "../src/stores";
import { zh } from "../web/shell/zh";
import { site } from "./help/site";

const fox = (name: string, summary = "", more: Partial<FirefoxItem> = {}): FirefoxItem => ({ id: name, slug: name.toLowerCase(), name, summary, users: 5000, rating: 4.5, ratings: 9, updated: "2026-01-02", site: null, perms: ["storage", "https://*/*"], ...more });
let n = 0;
const cr = (name: string, users = 5000, summary = "", site: string | null = null): ChromeItem => ({ id: String(n++), name, users, site, summary });
/** Something for the words to be rare among. */
const REST = Array.from({ length: 200 }, (_, i) => cr(`Thing${i} helper`, 200, `Does job${i} well`));
const FIRST = PORT_SET.first.chrome;
const list = (f: FirefoxItem[], c: ChromeItem[] = [], set: Partial<PortSet["chrome"]> = {}) => portIns(portItems(f, [...REST, ...c]), { ...FIRST, ...set });
const left = (...a: Parameters<typeof list>) => list(...a).map((r) => r.name);

test("a name that Chrome has is not missing there, however it is written", () => {
  expect(left([fox("Livemarks")])).toEqual(["Livemarks"]);
  expect(left([fox("Image Picker")], [cr("Pickers of Images")])).toEqual([]); // the same words
  expect(left([fox("Clear URLs")], [cr("ClearURLs - tidy links")])).toEqual([]); // written as one
  expect(left([fox("NoScript Security Suite")], [cr("NoScript")])).toEqual([]); // a part of it that is a name
  expect(left([fox("Keepa.com - Amazon Price Tracker")], [cr("Keepa - Amazon Price Tracker")])).toEqual([]);
  // a part that is an everyday word is no name
  expect(left([fox("Foxreplace Helper")], Array.from({ length: PORT_IN.rare }, () => cr("Helper")))).toEqual(["Foxreplace Helper"]);
});

test("the maker's other extension, a small one, and one that says the same of itself", () => {
  expect(left([fox("Zorbly", "", { site: "https://www.zorb.example/x" })], [cr("Another", 500, "", "zorb.example")])).toEqual([]);
  expect(left([fox("Zorbly", "", { site: "https://github.com/a/zorbly" })], [cr("Another", 500, "", "github.com")])).toEqual(["Zorbly"]);
  const says = "Rotates pictures sideways with the mouse wheel";
  expect(left([fox("Zorbly", says)], [cr("Wheelie", 5000, says)])).toEqual([]);
  // too few people use that one for the job to be taken, so it is shown as the nearest
  expect(list([fox("Zorbly", says)], [cr("Wheelie", 900, says)])[0]).toMatchObject({ name: "Zorbly", near: "Wheelie", near_users: 900 });
  expect(list([fox("Zorbly", "Something else")])[0]).toMatchObject({ near: null, near_id: null, near_users: null });
});

test("what Chrome cannot do, what is off limits and what cannot be compared is left out", () => {
  expect(["contextualIdentities", "theme", "tabHide", "browserSettings", "webRequestFilterResponse.serviceWorkerScript", "nativeMessaging"].map((p) => portWay(["tabs", p]))).toEqual(Array(6).fill(null));
  expect([portWay(["menus", "search", "webRequest"]), portWay(["webRequest", "webRequestBlocking"]), portWay([])]).toEqual(["same", "blocking", "same"]);
  expect(left([fox("Zorbly", "", { perms: ["contextualIdentities"] }), fox("Zorbly downloader"), fox("Zorbly", "Read past any paywall"), fox("Zorbly Tab & Search"), fox("翻訳"), fox("Greasemonkey"), fox("Zorbly", "", { users: FIRST.users - 1 })])).toEqual([]);
});

test("the conditions decide what of it is listed", () => {
  const says = "Rotates pictures sideways with the mouse wheel", z = fox("Zorbly", says);
  // the name, once enough people use what has it; the biggest one with it counts
  expect([left([z], [cr("Zorbly", 400), cr("Zorbly", 150)], { sameUsers: 401 }), left([z], [cr("Zorbly", 150), cr("Zorbly", 400)], { sameUsers: 400 })]).toEqual([["Zorbly"], []]);
  // likeness: a less alike one with more users counts as soon as it is alike enough
  const both = [cr("Wheelie", 900, says), cr("Turner", 50_000, "Rotates pictures sideways by keyboard")], items = portItems([z], [...REST, ...both]), [near, far] = items[0].nears;
  expect([near[1], far[1], near[3] > far[3], far[3] >= PORT_SET.floor.alike]).toEqual(["Wheelie", "Turner", true, true]);
  expect([left([z], both, { alike: far[3] + 1 }), left([z], both, { alike: far[3] }), left([z], both, { alike: far[3] + 1, alikeUsers: 900 })]).toEqual([["Zorbly"], [], []]);
  expect([left([fox("Zorbly", "", { perms: ["webRequestBlocking"] })]), left([fox("Zorbly", "", { perms: ["webRequestBlocking"] })], [], { blocking: false })]).toEqual([["Zorbly"], []]);
  expect([left([fox("Zorbly", "", { users: 600 })], [], { users: 600 }), left([fox("Zorbly", "", { users: 499 })], [], { users: 1 }), left([z], [], { words: ["sideways"] }), left([z], [], { skip: ["zorbly"] }), left([fox("Greasemonkey")], [], { skip: [] })]).toEqual([["Zorbly"], [], [], [], ["Greasemonkey"]]);
});

const page = (results: Record<string, unknown>[], n: number): Page => ({ count: results.length, page_count: Math.ceil(results.length / 50), results: results.slice((n - 1) * 50, n * 50) });
test("Mozilla's list is read to its last page, and a page that is missing stops it", async () => {
  const raw = Array.from({ length: 70 }, (_, i) => ({ id: i, slug: `s${i}`, name: { "en-US": `A${i}` }, summary: { "en-US": "Q &amp; A &lt;b&gt;" }, average_daily_users: 2000, current_version: { file: { permissions: ["tabs"] } } }));
  const all = await bigOnFirefox(async (_a, _b, n) => page(raw, n));
  expect([all.length, all[69].id, all[0].summary, all[0].perms]).toEqual([70, "69", "Q & A <b>", ["tabs"]]);
  expect(bigOnFirefox(async (_a, _b, n) => (n === 2 ? null : page(raw, n)))).rejects.toThrow("Page 2");
});

test("the list in the database is the last day's, and a page of it is sorted and filtered", async () => {
  const d = new Database(":memory:"), db: Db = { prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) };
  d.exec(PORT_ITEMS_SCHEMA);
  expect(await readPortIns(db)).toEqual({ day: null, rows: [] });
  const items = portItems([...Array.from({ length: 60 }, (_, i) => fox(`Zorb${i}x`, "It's a job", { users: 2000 + i })), fox("Blocky", "Holds up", { perms: ["webRequestBlocking"], users: 9000 })], [...REST, cr("Uphold", 900, "Holds up")]);
  d.exec(portItemsSql("2026-12-24", items)); d.exec(portItemsSql("2026-12-25", items));
  const got = await readPortIns(db);
  expect([got.day, got.rows.length, got.rows[0].near]).toEqual(["2026-12-25", 61, "Uphold"]);
  expect(got.rows).toEqual(portIns(items));
  const p = await portInsPage(got, new URLSearchParams(), FIRST);
  expect([p.total, p.rows.length, p.rows[0].name, p.day, p.facets, p.set]).toEqual([61, 25, "Blocky", "2026-12-25", { way: [["same", 60], ["blocking", 1]] }, { users: 1000, sameUsers: 100, alikeUsers: 1000 }]);
  expect((await portInsPage(got, new URLSearchParams("f.name=holds&f.way=blocking"), FIRST)).rows.map((r) => r.name)).toEqual(["Blocky"]);
  // nothing passes: still the day that was compared
  expect(await readPortIns(db, { ...FIRST, users: 10_000 })).toEqual({ day: "2026-12-25", rows: [] });
  d.exec(portItemsSql("2026-12-26", []));
  expect((await readPortIns(db)).rows).toEqual([]);
});

test("conditions that make no sense are refused, and what is typed is tidied", () => {
  const set = (chrome: object, firefox: object = {}) => readPortSet({ firefox: { ...PORT_SET.first.firefox, ...firefox }, chrome: { ...FIRST, ...chrome } });
  expect(readPortSet(PORT_SET.first)).toEqual(PORT_SET.first);
  for (const bad of [readPortSet(null), readPortSet({ firefox: {} }), set({ users: 499 }), set({ users: 1.5 }), set({ sameUsers: 99 }), set({ alike: 24 }), set({ alike: 101 }), set({ blocking: 1 }), set({ words: ["ab"] }), set({ words: "x" }), set({ skip: Array(201).fill(0).map((_, i) => `s${i}`) }), set({}, { otherUsers: 0 })]) { expect(typeof bad).toBe("string"); expect(zh(bad as string)).not.toBe(bad as string); }
  expect((set({ words: [" Cash  Back", "cash back", ""], skip: ["https://addons.mozilla.org/en-US/firefox/addon/Some-One/?src=x", "some-one"] }) as PortSet).chrome).toMatchObject({ words: ["cash back"], skip: ["some-one"] });
});

test("an administrator tries conditions and saves them, and both lists, the term's page and AI apps go by them at once", async () => {
  const kept = new Map<string, Response>();
  (globalThis as { caches?: unknown }).caches = { default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, v: Response) => { kept.set(r.url, v); } } };
  const d = new Database(":memory:"), DB: Db = { prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) };
  d.exec(STORES_SCHEMA); d.exec(portItemsSql("2026-12-25", portItems([fox("Zorbly"), fox("Quuxly", "", { users: 800 })], REST)));
  for (const [day, term, cu, lu] of [["2026-12-25", "sound stickers", 5000, null], ["2026-12-25", "tab notes", 5000, 300], ["2026-12-24", "old term", 5000, 0]] as const) d.query("INSERT INTO term_stores (day, term, store, n, chrome_users, leader_users, open) VALUES (?, ?, 'firefox', 1, ?, ?, 0)").run(day, term, cu, lu);
  const s = site({ LOGIN: "try", DB }), boss = s.browser(), ann = s.browser(), AT = "/api/admin/ports";
  await boss.byCode("boss@x.test"); await ann.byCode("ann@x.test");
  const total = async (who: typeof ann, q = "") => (await who.json<{ total: number }>(`/api/ports${q}`)).total;
  expect(await boss.json<AdminPorts>(AT)).toMatchObject({ set: PORT_SET.first, at: null, counts: { firefox: 1, chrome: 1 } });
  expect([await total(ann), await total(ann, "?to=chrome")]).toEqual([1, 1]);
  const wide: PortSet = { firefox: { chromeUsers: 1000, otherUsers: 301 }, chrome: { ...FIRST, users: 700 } };
  for (const what of [AT, `${AT}-try`]) expect((await ann.ask(what, { body: wide })).status).toBeGreaterThanOrEqual(403);
  expect(await boss.json<PortCounts>(`${AT}-try`, { body: wide })).toEqual({ firefox: 2, chrome: 2 });
  expect([await total(ann), await total(ann, "?to=chrome"), (await boss.ask(AT, { body: { ...wide, chrome: {} } })).status]).toEqual([1, 1, 400]);
  expect((await boss.json<{ stores: { open: number }[] }>("/api/stores?term=tab+notes")).stores[0].open).toBe(0);
  expect(await boss.json<AdminPorts>(AT, { body: wide })).toMatchObject({ set: wide, at: expect.any(Number), counts: { firefox: 2, chrome: 2 } });
  expect([await total(ann), await total(ann, "?to=chrome")]).toEqual([2, 2]);
  expect((await boss.json<{ stores: { open: number }[] }>("/api/stores?term=tab+notes")).stores[0].open).toBe(1);
  // an administrator's browser asks again, others keep a page for an hour
  expect([(await boss.ask("/api/ports")).headers.get("Cache-Control"), (await ann.ask("/api/ports")).headers.get("Cache-Control")]).toEqual(["private, max-age=0", "private, max-age=3600"]);
  expect(s.rows("SELECT what FROM admin_log WHERE what = 'ports'")).toHaveLength(1);
  const told = JSON.stringify(await ann.json("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_other_stores", arguments: { to: "chrome" } } } }));
  expect([told.includes("Quuxly"), told.includes("greasemonkey")]).toEqual([true, false]);
});

test("the Chrome side comes page by page, without small ones and ones that left the store", () => {
  const d = new Database(":memory:"), id = (c: string) => c.repeat(32);
  d.exec(ITEMS_SCHEMA);
  for (const [c, users] of [["a", 500], ["b", 50], ["c", 100], ["d", 900], ["e", 800]] as const) d.query("INSERT INTO items (id, name, users) VALUES (?, 'x', ?)").run(id(c), users);
  d.query("INSERT INTO items_gone VALUES (?, '2026-12-01')").run(id("d"));
  const ids = (after: string) => (d.query(chromePageSql(after, 2)).all() as ChromeItem[]).map((x) => x.id[0]);
  expect([ids(""), ids(id("c"))]).toEqual([["a", "c"], ["e"]]);
});

test("the new lines read in Chinese", () => {
  expect(zh("The list shows 144 now, and 190 with these changes")).toBe("名单现在有 144 个，改后会是 190 个");
  expect([zh("Missing on Chrome"), zh("149 extensions, read 2026-12-25"), zh("nearest on Chrome")]).toEqual(["Chrome 上缺的", "149 个插件，读取于 2026-12-25", "Chrome 上最接近的"]);
});
