// What only Firefox has: which Firefox extensions pass for missing on Chrome, the list in D1, and its page.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import type { Page } from "../src/amo";
import { PORT_IN } from "../src/config";
import type { Db } from "../src/items";
import { portInsPage } from "../src/lists";
import { chromePageSql, PORT_INS_SCHEMA, portIns, portInsSql, portWay, readPortIns, type ChromeItem, type FirefoxItem } from "../src/portins";
import { ITEMS_SCHEMA } from "../src/backfill";
import { bigOnFirefox } from "../scripts/portins";
import { zh } from "../web/shell/zh";

const fox = (name: string, summary = "", more: Partial<FirefoxItem> = {}): FirefoxItem => ({ id: name, slug: name.toLowerCase(), name, summary, users: 5000, rating: 4.5, ratings: 9, updated: "2026-01-02", site: null, perms: ["storage", "https://*/*"], ...more });
let n = 0;
const cr = (name: string, users = 5000, summary = "", site: string | null = null): ChromeItem => ({ id: String(n++), name, users, site, summary });
/** Something for the words to be rare among. */
const REST = Array.from({ length: 200 }, (_, i) => cr(`Thing${i} helper`, 200, `Does job${i} well`));
const left = (f: FirefoxItem[], c: ChromeItem[] = []) => portIns(f, [...REST, ...c]).map((r) => r.name);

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
  expect(portIns([fox("Zorbly", says)], [...REST, cr("Wheelie", 900, says)])[0]).toMatchObject({ name: "Zorbly", near: "Wheelie", near_users: 900 });
  expect(portIns([fox("Zorbly", "Something else")], REST)[0]).toMatchObject({ near: null, near_id: null, near_users: null });
});

test("what Chrome cannot do, what is off limits and what cannot be compared is left out", () => {
  expect(["contextualIdentities", "theme", "tabHide", "browserSettings", "webRequestFilterResponse.serviceWorkerScript", "nativeMessaging"].map((p) => portWay(["tabs", p]))).toEqual(Array(6).fill(null));
  expect([portWay(["menus", "search", "webRequest"]), portWay(["webRequest", "webRequestBlocking"]), portWay([])]).toEqual(["same", "blocking", "same"]);
  expect(left([fox("Zorbly", "", { perms: ["contextualIdentities"] }), fox("Zorbly downloader"), fox("Zorbly", "Read past any paywall"), fox("Zorbly Tab & Search"), fox("翻訳"), fox("Greasemonkey"), fox("Zorbly", "", { users: PORT_IN.minUsers - 1 })])).toEqual([]);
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
  d.exec(PORT_INS_SCHEMA);
  expect(await readPortIns(db)).toEqual({ day: null, rows: [] });
  const rows = portIns([...Array.from({ length: 60 }, (_, i) => fox(`Zorb${i}x`, "It's a job", { users: 2000 + i })), fox("Blocky", "Holds up", { perms: ["webRequestBlocking"], users: 9000 })], REST);
  d.exec(portInsSql("2026-12-24", rows)); d.exec(portInsSql("2026-12-25", rows));
  const got = await readPortIns(db);
  expect([got.day, got.rows.length]).toEqual(["2026-12-25", 61]);
  expect(got.rows).toEqual(rows);
  const p = await portInsPage(got, new URLSearchParams());
  expect([p.total, p.rows.length, p.rows[0].name, p.day, p.facets]).toEqual([61, 25, "Blocky", "2026-12-25", { way: [["same", 60], ["blocking", 1]] }]);
  expect((await portInsPage(got, new URLSearchParams("f.name=holds&f.way=blocking"))).rows.map((r) => r.name)).toEqual(["Blocky"]);
  d.exec(portInsSql("2026-12-26", []));
  expect((await readPortIns(db)).rows).toEqual([]);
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
  expect([zh("Missing on Chrome"), zh("149 extensions, read 2026-12-25"), zh("nearest on Chrome")]).toEqual(["Chrome 上缺的", "149 个插件，读取于 2026-12-25", "Chrome 上最接近的"]);
});
