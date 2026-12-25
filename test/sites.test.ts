// Extensions by website: which sites an extension is made for, what the daily count writes, and what the page and the administrator get.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ITEMS_SCHEMA } from "../src/backfill";
import { BESIDE, fieldOf, wordsOf, type Beside } from "../src/beside";
import { LIMITS, SITES } from "../src/config";
import type { Db } from "../src/items";
import type { AdminSites, SiteSet } from "../src/me";
import { hostIn } from "../src/sitehost";
import { above, readSite, siteFacts, type SiteAnswer, type SitesAnswer, type Suggested } from "../src/sites";
import { chancesOf, newsOf, type SitePanel } from "../src/sitepanel";
import { readSiteSet } from "../src/siteset";
import { askingPageSql, goneSites, goneSql, hostsOf, leftSql, MARKS_SQL, sitesSql, tallySites, type Asking, type Left } from "../src/sitesmake";
import { STEPS } from "../src/steps";
import { storeItemsSql, STORES_SCHEMA } from "../src/stores";
import { SCHEMA } from "../scripts/d1";
import { zh } from "../web/shell/zh";
import { site } from "./help/site";

const NOW = Date.parse("2026-12-25"), first = SITES.first, id = (n: number) => [...String(n).padStart(32, "0")].map((c) => String.fromCharCode(97 + Number(c))).join("");
const one = (n: number, hosts: string[], over: Partial<Asking> = {}): Asking => ({ id: id(n), name: `Ext ${n}`, users: n * 100, created: "2025-01-01", updated: "2026-12-01", publisher: `p${n}`, site: null, hosts: JSON.stringify(hosts), before: null, ...over });

test("a website is found in whatever was typed", () => {
  expect(["https://www.LinkedIn.com/in/x?y#z", "*://*.linkedin.com/*", "linkedin.com:443", " user@linkedin.com. "].map(hostIn)).toEqual(Array(4).fill("linkedin.com"));
  expect(["linkedin", "", "a b.com", "<all_urls>", "'; DROP"].map(hostIn)).toEqual(Array(5).fill(null));
  expect(above("mail.google.com")).toEqual(["mail.google.com", "google.com"]);
});

test("an extension for every site is made for none", () => {
  for (const all of ["<all_urls>", "*://*/*", "https://*/*"]) expect(hostsOf(JSON.stringify(["https://x.com/*", all]))).toBeNull();
  expect(hostsOf(JSON.stringify(["https://www.x.com/*", "*://x.com/a", "https://api.x.com/*", "file:///*"]))).toEqual(["x.com"]);
  expect([hostsOf(null), hostsOf("nonsense"), hostsOf("[]")]).toEqual([[], [], []]);
  const t = tallySites([one(1, ["<all_urls>"]), one(2, Array.from({ length: 11 }, (_, i) => `https://s${i}.com/*`)), one(3, ["https://x.com/*"])], 10, NOW);
  expect([[...t.sites.keys()], t.read]).toEqual([["x.com"], 3]);
});

test("country addresses count with the main one, parts have a count of their own", () => {
  const shop = ["https://www.shop.com/*", "https://www.shop.de/*", "https://www.shop.co.uk/*"], t = tallySites([one(1, shop), one(2, shop), one(3, ["https://mail.shop.com/*"]), one(4, ["https://mail.shop.com/*"]), one(5, ["https://mail.shop.com/*"], { created: "2026-12-01" }), one(6, ["https://other.de/*", "https://other.org/*"])], 10, NOW);
  expect(Object.fromEntries(t.alias)).toEqual({ "shop.de": "shop.com", "shop.co.uk": "shop.com" });
  expect(t.sites.get("shop.com")).toMatchObject({ n: 5, users: 1500, recent: 1, pubs: 5, own: false, topName: "Ext 5", parent: null, parts: [["mail.shop.com", 3]] });
  expect(t.sites.get("mail.shop.com")).toMatchObject({ n: 3, parent: "shop.com" });
  expect([...t.sites.keys()].filter((s) => s.startsWith("other"))).toEqual(["other.de", "other.org"]);
  expect(tallySites([one(1, ["https://zoom.com/*"], { site: "zoom.com" })], 10, NOW).sites.get("zoom.com")!.own).toBe(true);
});

const run = (d: Database): Db => ({ prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) });
const marks = (d: Database) => new Map((d.query(MARKS_SQL).all() as { site: string; mark: string }[]).map((r) => [r.site, r.mark]));

test("the count goes into D1 in statements it takes, and only what changed is written", async () => {
  const d = new Database(":memory:"), many = Array.from({ length: 900 }, (_, i) => one(i + 1, ["https://big.com/*"], { name: `It's "${"長".repeat(40)}" ${i}` })), all = [...many, one(1000, ["https://gone.com/*"]), one(1001, ["https://still.com/*"])];
  const sql = sitesSql(tallySites(all, 10, NOW), new Map(), 1000, "2026-12-25");
  expect(Math.max(...sql.map((s) => Buffer.byteLength(s)))).toBeLessThan(100_000);
  for (const s of sql) d.exec(s);
  const { items } = await readSite(run(d), "big.com");
  expect([items.length, items[0]]).toEqual([900, { id: id(900), name: many[899].name!, users: 90_000, created: "2025-01-01", updated: "2026-12-01", gain: null }]);
  const next = sitesSql(tallySites([...many.slice(0, 899), one(1001, ["https://still.com/*"])], 10, NOW), marks(d), 1000, "2026-12-26");
  expect(next.join("\n")).not.toContain("still.com");
  for (const s of next) d.exec(s);
  expect([(await readSite(run(d), "big.com")).items.length, (await readSite(run(d), "gone.com")).row]).toEqual([899, null]);
  expect(sitesSql(tallySites([...many.slice(0, 899), one(1001, ["https://still.com/*"])], 10, NOW), marks(d), 1000, "2026-12-26")).toHaveLength(2);
});

test("the manifests are read a page at a time, without the ones that left", () => {
  const d = new Database(":memory:"); d.exec(SCHEMA + ITEMS_SCHEMA);
  for (const n of [1, 2, 3]) { d.query("INSERT INTO items (id, name, users, read) VALUES (?, 'X', 200, '2026-12-24')").run(id(n)); d.query("INSERT INTO details (id, perms, hosts, read) VALUES (?, '[]', ?, '2026-12-24')").run(id(n), JSON.stringify(n === 3 ? ["https://x.com/*", "<all_urls>"] : ["https://x.com/*"])); }
  for (const [n, day, u] of [[1, "2026-11-01", 90], [1, "2026-11-20", 100], [1, "2026-12-24", 200], [2, "2026-12-24", 200]] as const) d.query("INSERT INTO users VALUES (?, ?, ?)").run(id(n), day, u);
  const page = (after: string, limit: number) => d.query(askingPageSql(after, "2026-11-25", limit)).all() as Asking[];
  expect(page("", 2).map((x) => [x.id, x.before])).toEqual([[id(1), 100], [id(2), null]]);
  expect(page(id(2), 2).map((x) => x.hosts)).toEqual(['["<all_urls>"]']);
  d.exec(`INSERT INTO items_gone (id, day) VALUES ('${id(2)}', '2026-12-25')`);
  expect(page("", 9).map((x) => x.id)).toEqual([id(1), id(3)]);
});

test("the numbers of a site", () => {
  const items = [1000, 400, 300, 200, 100, 50, 50].map((users, i) => ({ id: id(i), name: `E${i}`, users, gain: [null, 0, 15, 5, 40, null, null][i], created: i > 4 ? "2026-12-01" : "2020-01-01", updated: "2025-12-01" }));
  const f = siteFacts({ site: "x.com", parent: null, parts: null }, items, first, NOW);
  // 15 of 285 is 5%, 5 users are too few to say
  expect(f).toMatchObject({ n: 7, users: 2100, recent: 2, again: 4, growing: 2, share: [1000, 1000, 100], stale: 389 });
  expect(siteFacts({ site: "x.com", parent: null, parts: null }, items, { ...first, stale: 390 }, NOW).stale).toBeNull();
});

/** A site whose store has 100 extensions, `read` of them read. busy.com has 12 of them, open.com 2 of two publishers, own.com its own, and cdn.net is left out. */
async function start(read: number) {
  const d = new Database(":memory:"); d.exec(ITEMS_SCHEMA);
  const items = [...Array.from({ length: 12 }, (_, i) => one(i + 1, ["https://busy.com/*"], { users: 5000 })), one(20, ["https://open.com/*", "https://cdn.net/*"], { users: 90_000, updated: "2024-01-01" }), one(21, ["https://open.com/*", "https://cdn.net/*"], { users: 10_000 }), one(22, ["https://own.com/*"], { users: 70_000, site: "own.com" }), one(23, ["https://own.com/*"])];
  const t = tallySites(items, 10); t.read = read;
  for (const s of sitesSql(t, new Map(), 100, "2026-12-25")) d.exec(s);
  (globalThis as { caches?: unknown }).caches = { default: { match: async () => undefined, put: async () => {} } };
  const s = site({ DB: run(d) }), ann = s.browser(), boss = s.browser();
  await ann.byCode("ann@x.test"); await boss.byCode("boss@x.test");
  return { d, ann, boss, out: s.browser() };
}
const skip = [...first.skip, "cdn.net"];

test("until enough is read, the list of open websites stays closed", async () => {
  const { ann, boss, out } = await start(94);
  await boss.ask("/api/admin/sites", { body: { ...first, skip } });
  const a = await ann.json<SitesAnswer>("/api/sites?view=few");
  expect([a.view, a.coverage, a.rows.map((r) => r.site)]).toEqual(["used", { read: 94, store: 100, day: "2026-12-25", ready: false, at: 95 }, ["open.com", "own.com", "busy.com"]]);
  expect((await out.ask("/api/sites")).status).toBe(401);
});

test("one website, the lists, and what an administrator sets", async () => {
  const { d, ann, boss } = await start(95), AT = "/api/admin/sites", few = async () => (await ann.json<SitesAnswer>("/api/sites?view=few")).rows.map((r) => r.site);
  expect((await ann.ask(AT)).status).toBeGreaterThanOrEqual(403);
  expect(await boss.json<AdminSites>(AT)).toMatchObject({ set: first, at: null, count: 2, read: 95, store: 100 });
  const set: SiteSet = { ...first, skip };
  expect(await boss.json<AdminSites>(`${AT}-try`, { body: { ...set, most: 12 } })).toMatchObject({ count: 2 });
  expect(await boss.json<AdminSites>(AT, { body: set })).toMatchObject({ set, at: expect.any(Number), count: 1 });
  expect(await few()).toEqual(["open.com"]);
  const got = await ann.json<SiteAnswer>("/api/sites?s=https%3A%2F%2Fwww.open.com%2Fjobs");
  expect(got).toMatchObject({ asked: "open.com", total: 2, facts: { site: "open.com", n: 2, users: 100_000, share: [90_000, 10_000, 0] } });
  expect(got.facts!.stale).toBeGreaterThan(365);
  expect((await ann.json<SiteAnswer>("/api/sites?s=open")).facts!.site).toBe("open.com");
  expect(await ann.json<SiteAnswer>("/api/sites?s=open.xyz")).toMatchObject({ facts: null, rows: [], near: [{ site: "open.com", n: 2 }] });
  expect(await ann.json<Suggested[]>("/api/sites/like?q=o")).toEqual([]);
  expect((await ann.json<Suggested[]>("/api/sites/like?q=cdn")).length + (await ann.json<Suggested[]>("/api/sites/like?q=cdn.net")).length).toBe(1);
  // taken off at its publisher's wish: gone at once, before the next count
  d.exec(`CREATE TABLE IF NOT EXISTS removed (id TEXT PRIMARY KEY); INSERT INTO removed (id) VALUES ('${id(20)}')`);
  expect((await ann.json<SiteAnswer>("/api/sites?s=open.com")).rows.map((r) => r.id)).toEqual([id(21)]);
  expect((await ann.json<SitesAnswer>("/api/sites")).rows.find((r) => r.site === "open.com")).toMatchObject({ top: "", topName: "" });
});

test("a list is 25 to a page", async () => {
  const { ann, d } = await start(95);
  for (const s of sitesSql(tallySites(Array.from({ length: 60 }, (_, i) => one(i + 1, ["https://many.com/*"])), 10), marks(d), 100, "2026-12-25")) d.exec(s);
  const a = await ann.json<SiteAnswer>("/api/sites?s=many.com&page=2");
  expect([a.rows.length, a.total]).toEqual([10, 60]);
});

test("conditions that make no sense are refused, in both languages", () => {
  expect(readSiteSet({ ...first, skip: ["https://www.A.com/x", "a.com", ""] })).toEqual({ ...first, skip: ["a.com"] });
  for (const bad of [null, { ...first, users: 999 }, { ...first, ready: 101 }, { ...first, wide: 1.5 }, { ...first, skip: ["nonsense"] }, { ...first, skip: "a.com" }]) { const said = readSiteSet(bad); expect(typeof said).toBe("string"); expect(zh(said as string)).toMatch(/[一-龥]/); }
});

test("what can be replaced on a website, and what is new there", () => {
  const x = (n: number, users: number, over: object = {}) => ({ id: id(n), name: `E${n}`, users, gain: null, created: "2025-01-01", updated: "2026-12-01", ...over });
  const items = [x(1, 9000, { updated: "2024-12-25" }), x(2, 8000), x(3, 7000), x(4, 5000, { gain: 1000, created: "2026-12-01" }), x(5, 2000, { gain: 1500 }), x(6, 999, { updated: "2020-01-01" })];
  const c = chancesOf(items, { rated: [{ id: id(2), rating: 2.04, ratings: 50 }, { id: id(3), rating: 1, ratings: 9 }, { id: id(4), rating: 3.5, ratings: 90 }], gone: [{ id: id(9), name: "Left", users: 8500, day: "2026-12-20" }] }, first, NOW);
  // few ratings say little, 3.5 is not low, and a small one is no chance
  expect(c.map(({ name, gone, stale, rating, ratings }) => [name, gone, stale, rating, ratings])).toEqual([["E1", null, 730, null, null], ["Left", "2026-12-20", null, null, null], ["E2", null, null, 2, 50]]);
  const news = newsOf(items, first, NOW);
  expect([news.fresh.map((i) => i.name), news.rising.map((i) => i.name)]).toEqual([["E4"], ["E5", "E4"]]);
});

test("the extension is told about the website a person is on, without a login", async () => {
  const { d, out, boss } = await start(50);
  expect((await boss.ask("/api/admin/limits", { body: { on: true, features: LIMITS.first } })).status).toBe(200);
  for (const [n, users, hosts] of [[30, 4000, ["https://www.open.com/*"]], [31, 5000, ["<all_urls>"]], [32, 900, ["https://open.com/*"]]] as const) {
    d.query("INSERT INTO items (id, name, users) VALUES (?, 'It''s gone', ?)").run(id(n), users);
    d.query("INSERT INTO details (id, hosts) VALUES (?, ?)").run(id(n), JSON.stringify(hosts));
    d.query("INSERT INTO items_gone (id, day) VALUES (?, '2026-12-20')").run(id(n));
  }
  d.query("INSERT INTO items (id, name, users, rating, ratings) VALUES (?, 'x', 10000, 2.5, 40)").run(id(21));
  for (const s of goneSql(goneSites(d.query(leftSql("2026-09-26")).all() as Left[], new Map()))) d.exec(s);
  d.query("INSERT INTO icons (id, url) VALUES (?, 'https://lh3.googleusercontent.com/x'), (?, 'https://lh3.googleusercontent.com/y')").run(id(21), id(1));
  const got = await out.json<SitePanel>("/api/sites/here?s=https%3A%2F%2Fwww.open.com%2Fjobs");
  expect(got).toMatchObject({ asked: "open.com", facts: { n: 2 }, more: 0, coverage: { ready: false } });
  // only of the ones it shows
  expect(got.icons).toEqual({ [id(21)]: "https://lh3.googleusercontent.com/x" });
  expect(got.chances.map((c) => [c.name, !!c.gone, !!c.stale, c.rating])).toEqual([["Ext 20", false, true, null], ["Ext 21", false, false, 2.5], ["It's gone", true, false, null]]);
  expect((await out.ask("/api/sites?s=open.com")).status).toBe(401);
  expect(await out.json<SitePanel>("/api/sites/here?s=nobody.org")).toMatchObject({ facts: null, top: [], chances: [], news: { fresh: [], rising: [] } });
  expect((await out.ask("/api/sites/here?s=nonsense")).status).toBe(400);
});

test("the extension is told about an extension beside its store page a few times a day without a login, and not about the rest of its page", async () => {
  const { d, out, boss } = await start(50);
  expect((await boss.ask("/api/admin/limits", { body: { on: true, features: { ...LIMITS.first, beside: { visitor: 2, member: null, pro: null } } } })).status).toBe(200);
  for (const n of [40, 41, 42]) d.query("INSERT INTO items (id, name, users) VALUES (?, ?, 100)").run(id(n), `Tidy tabs ${n}`);
  // one that no scan read takes no use
  expect((await out.ask(`/api/item/here?id=${id(49)}`)).status).toBe(404);
  expect(await out.json<{ item: { name: string } }>(`/api/item/here?id=${id(40)}`)).toMatchObject({ item: { name: "Tidy tabs 40" } });
  expect([(await out.ask(`/api/item/here?id=${id(41)}`)).status, (await out.ask(`/api/item/here?id=${id(42)}`)).status, (await out.ask(`/api/item?id=${id(40)}`)).status]).toEqual([200, 429, 401]);
  expect((await boss.ask(`/api/item/here?id=${id(42)}`)).status).toBe(200);
});

test("beside a store page: what the page itself does not say, and no more than is drawn", async () => {
  const { d, boss: out } = await start(50);
  d.exec(STORES_SCHEMA);
  for (const n of Array.from({ length: 6 }, (_, i) => 40 + i))
    d.query("INSERT INTO items (id, name, users, publisher, site) VALUES (?, ?, ?, 'p', 'tidy.example')").run(id(n), `Tidy tabs ${n}`, n * 100);
  const manifest = d.query("INSERT INTO details (id, perms, hosts, optional, related, pub_name, read) VALUES (?, ?, ?, '[]', '[]', 'Ann', '2026-12-25')");
  manifest.run(id(40), '["storage","https://api.tidy.example/*"]', '["https://*.youtube.com/*","https://www.youtube.com/watch","https://github.com/*"]');
  // eight others with a like name, by other publishers: five are named with their icons, and how many more its page on the site has
  for (let n = 60; n < 68; n++) d.query("INSERT INTO items (id, name, users, publisher) VALUES (?, ?, ?, ?)").run(id(n), `Tidy ${n}`, n, `q${n}`);
  d.query("INSERT INTO icons (id, url) VALUES (?, 'https://lh3.googleusercontent.com/a')").run(id(67));
  for (const sql of storeItemsSql("firefox", [{ id: "1", slug: "tidy", name: "Tidy tabs 40", summary: "", users: 70, weekly: 1, rating: 4, ratings: 9, created: null, updated: null, site: "https://tidy.example/", publisher: "Ann" }], "2026-12-25")) d.exec(sql);
  const at = (n: number) => out.json<Beside>(`/api/item/here?id=${id(n)}`), p = await at(40);
  expect(p.perms).toEqual(["storage"]);
  expect(p.firefox).toEqual({ slug: "tidy", users: 70 });
  expect(p.publisher).toMatchObject({ items: 6, name: "Ann" });
  expect([p.similar.map((x) => x.name), p.more]).toEqual([["Tidy 67", "Tidy 66", "Tidy 65", "Tidy 64", "Tidy 63"], 3]);
  expect(p.icons).toEqual({ [id(67)]: "https://lh3.googleusercontent.com/a" });
  expect(p.publisher!.others.length).toBe(BESIDE.siblings);
  expect(Object.keys(p)).not.toContain("details");
  // its manifest has not been read: that is not the same as asking for nothing
  expect(await at(42)).toMatchObject({ perms: null, firefox: null });
});

test("the words of a name: phrases first, the ones fewest share before others, none that is its own alone", () => {
  const k = (term: string, names: number) => ({ term, names, recent: 1, checked: false });
  expect(wordsOf([k("tabs", 900), k("tidy", 1), k("tab manager", 80), k("tidy tabs", 3), k("manager", 90), k("save", 10)]).map((x) => x.term)).toEqual(["tidy tabs", "tab manager", "save"]);
  expect(wordsOf([k("product demo", 13), k("product demo recorder", 4), k("interactive product demo", 5)]).map((x) => x.term)).toEqual(["product demo recorder", "interactive product demo"]);
});

test("where an extension stands: every one of its category is on a step, with who has just as many users", () => {
  const f = fieldOf([{ users: 0, n: 7 }, { users: 1, n: 5 }, { users: 9, n: 2 }, { users: 400_000, n: 39 }, { users: 60_000_000, n: 1 }], 400_000);
  expect(f.n.reduce((a, b) => a + b)).toBe(54);
  expect([STEPS[f.at], f.n[f.at], f.tied, f.n[0], f.n.at(-1)]).toEqual([200_000, 39, 38, 7, 1]);
});
