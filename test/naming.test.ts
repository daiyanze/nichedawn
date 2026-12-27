// The name check: which names are the same or close, which carry a brand, Firefox's names packed in D1, the answer and its settings.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { LIMITS, NAMING } from "../src/config";
import type { Db } from "../src/items";
import type { AdminNames, NameAnswer } from "../src/me";
import { readNameSet } from "../src/nameset";
import { apart, brandsIn, Finder, fullNames, STORE_NAMES_SQL, take } from "../src/naming";
import { REMOVED_SCHEMA } from "../src/removed";
import { STORES_SCHEMA } from "../src/stores";
import { zh } from "../web/shell/zh";
import { site, SITE } from "./help/site";

const far = (a: string, b: string, most = 2) => apart(take(a), take(b), most);
const id = (c: string) => c.repeat(32);

describe("two names", () => {
  test("the same, however they are written", () => {
    for (const b of ["tab manager", "TabManager", "Tab Manager™", "Tab Manager - sort and group", "Tab Manager: Windows"]) expect(far("Tab Manager", b)).toBe(0);
    expect(far("Toby", "Toby: Tab Manager & Session Saver")).toBe(0);
    expect(far("Don't Sleep", "Dont Sleep")).toBe(0);
    expect(far("标签管理", "标签 管理")).toBe(0);
  });
  test("a letter or some words apart", () => {
    expect([far("Grammerly", "Grammarly: AI Writing"), far("Toby", "Tody")]).toEqual([0.5, null]);
    expect([far("Tab Manager", "Tab Manager Plus"), far("Tab Manager", "Simple Tabs Manager Pro"), far("Tab Manager", "One Two Three Tab Manager")]).toEqual([1, 2, null]);
    expect([far("Quick Tab Sorter", "Super Tab Sorter"), far("Quick Tab Sorter", "Tab Sorter")]).toEqual([1, 1]);
    // half of it shared is not close
    expect([far("Tab Manager", "Tab Sorter"), far("Tab Manager", "Password Vault"), far("Tab Manager", "Tab Manager Plus", 0)]).toEqual([null, null, null]);
    expect([far("翻译", "划词翻译"), far("翻译", "网页全文双语翻译")]).toEqual([1, null]);
  });
  test("the quick look at a line lets through every name the full one takes", () => {
    const names = ["tab manager", "TabManager", "T-ab Manager", "Tab Manger", "ab Manager", "Tabs manager plus", "Ｔａｂ Manager"];
    const f = new Finder("Tab Manager", { words: 2, users: 0 });
    f.read("chrome", fullNames(names.map((name, i) => ({ id: String(i), users: i, name })), 1)[0]);
    expect(f.found().rows.map((r) => r.name).sort()).toEqual(names.filter((n) => far("Tab Manager", n) !== null).sort());
    expect(f.found().rows).toHaveLength(names.length);
  });
});

test("a brand is no trouble where the name says what it works with", () => {
  const { brands } = NAMING.first, of = (n: string) => brandsIn(n, brands).map((b) => [b.brand, b.ok, b.better]);
  expect(of("YouTube Downloader")).toEqual([["YouTube", false, "Downloader for YouTube"]]);
  expect(of("Downloader for YouTube")).toEqual([["YouTube", true, null]]);
  expect(of("Save to Notion")).toEqual([["Notion", true, null]]);
  expect(of("YouTubeSaver")).toEqual([["YouTube", false, "Saver for YouTube"]]);
  expect(of("Export Google Docs")).toEqual([["Google Docs", false, "Export for Google Docs"]]);
  expect(of("适用于微信的翻译")).toEqual([["微信", true, null]]);
  expect(of("ChatGPT")).toEqual([["ChatGPT", false, null]]);
  // moving one of two leaves the other where it is
  expect(of("ChatGPT Claude Exporter").map((b) => b[2])).toEqual([null, null]);
  expect([of("Slacker Timer"), of("Tab Manager")]).toEqual([[], []]);
  // what the better name says is not found fault with again
  for (const [, , better] of of("YouTube Downloader")) expect(of(better as string).every((b) => b[1])).toBe(true);
});

test("settings that make no sense are refused, in both languages", () => {
  const set = (o: object) => readNameSet({ ...NAMING.first, ...o });
  expect(set({})).toEqual(NAMING.first);
  expect(set({ brands: [" Google  Docs", "", "google docs"] })).toMatchObject({ brands: ["google docs"] });
  for (const bad of [readNameSet(null), set({ words: 4 }), set({ words: 1.5 }), set({ users: -1 }), set({ brands: "x" }), set({ brands: ["x"] }), set({ brands: Array.from({ length: 501 }, (_, i) => `b${i}`) })]) { expect(typeof bad).toBe("string"); expect(zh(bad as string)).not.toBe(bad as string); }
});

test("a check counts, leaves out itself and the removed, and goes by what an administrator set", async () => {
  const d = new Database(":memory:"), DB: Db = { prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) };
  d.exec(STORES_SCHEMA); d.exec(REMOVED_SCHEMA);
  d.query("INSERT INTO removed (id) VALUES (?)").run(id("d"));
  const files = fullNames([["a", "Zorb Sorter", 500], ["b", "Zorb Sorter Plus", 90], ["c", "Super Zorb Sorter", 5000], ["d", "ZorbSorter", 9000]].map(([c, name, users]) => ({ id: id(c as string), name: name as string, users: users as number })), 2);
  const ASSETS = { fetch: async (r: Request) => {
    const p = new URL(r.url).pathname, m = /full-(\d)\.txt$/.exec(p);
    return m ? new Response(files[Number(m[1])]) : p === "/data/names/index.json" ? Response.json({ day: "2026-12-25", full: 2 }) : new Response("<html>shell</html>", { headers: { "Content-Type": "text/html" } });
  } } as unknown as Fetcher;
  const s = site({ LOGIN: "try", DB, ASSETS }), boss = s.browser(), ann = s.browser();
  s.rows("INSERT INTO settings (key, value, at) VALUES ('rules', ?, 1)", JSON.stringify({ on: true, features: { ...LIMITS.first, names: { visitor: 0, member: 3, pro: 3 } } }));
  await boss.byCode("boss@x.test"); await ann.byCode("ann@x.test");
  const ask = (name: string, more: object = {}) => ann.ask("/api/name", { body: { name, ...more } }), got = async (r: Response | Promise<Response>) => (await (await r).json()) as NameAnswer;
  expect((await s.browser().ask("/api/name", { body: { name: "Zorb" } })).status).toBe(401);
  // Firefox has not been read since there is a name check
  expect(await got(ask("Zorb Sorter"))).toMatchObject({ firefox: false, day: "2026-12-25" });
  const add = d.query("INSERT INTO store_items (store, id, slug, name, users) VALUES ('firefox', ?, ?, ?, ?)");
  for (let i = 0; i < NAMING.perPart; i++) add.run(`x${i}`, `s${i}`, `Thing ${i}`, null);
  add.run("z", "zorb", "Zorb\tSorter", 700);
  d.exec(STORE_NAMES_SQL); d.exec(STORE_NAMES_SQL);
  expect(d.query("SELECT part FROM store_names ORDER BY part").all()).toEqual([{ part: 0 }, { part: 1 }]);
  const r = await got(ask("Zorb Sorter"));
  expect(r).toMatchObject({ firefox: true, same: 2, near: 1, most: 700, brands: [] });
  expect(r.rows.map((x) => [x.store, x.id, x.users, x.how])).toEqual([["firefox", "zorb", 700, "same"], ["chrome", id("a"), 500, "same"], ["chrome", id("c"), 5000, "word"]]);
  // nothing typed is no use; the third one is the last of the day
  for (const bad of ["", "!", "x".repeat(NAMING.most + 1)]) expect((await ask(bad)).status).toBe(400);
  expect(s.rows<{ n: number }>("SELECT n FROM feature_uses WHERE feature = 'names'")).toEqual([{ n: 2 }]);
  expect((await got(ask("Zorb Sorter", { id: id("a") }))).rows.map((x) => x.id)).not.toContain(id("a"));
  expect((await ask("Zorb Sorter")).status).toBe(429);
  // the settings
  const AT = "/api/admin/names", set = { words: 0, users: 0, brands: ["Zorb"] };
  expect((await ann.ask(AT, { body: set })).status).toBeGreaterThanOrEqual(403);
  expect([(await boss.ask(AT, { body: { ...set, words: 9 } })).status, await boss.json<AdminNames>(AT)]).toMatchObject([400, { at: null, set: NAMING.first }]);
  expect(await boss.json<AdminNames>(AT, { body: set })).toMatchObject({ set, at: expect.any(Number) });
  expect(await got(boss.ask("/api/name", { body: { name: "Zorb Sorter" } }))).toMatchObject({ near: 0, brands: [{ brand: "Zorb", ok: false, better: "Sorter for Zorb" }] });
  expect((await boss.ask(`${SITE}/data/names/full-0.txt`)).status).toBe(200);
  expect((await ann.ask("/data/names/full-0.txt")).status).toBe(404);
});
