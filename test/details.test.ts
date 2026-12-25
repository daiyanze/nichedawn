// The rest of a detail page: parsing it, keeping it in D1 with its changes, and what the extension page says about it.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ITEMS_SCHEMA, upsertSql } from "../src/backfill";
import { details, HOSTS_MAX, manifest, parseItems } from "../src/cws";
import { itemPage, type Db } from "../src/items";
import type { DetailLine } from "../src/pipeline";
import { detailsSql, parseDetails, removedSql, SCHEMA, STATEMENT_BYTES } from "../scripts/d1";
import { around, changeText } from "../src/change";
import { permRows, siteAccess } from "../web/lib/perms";
import { zh } from "../web/shell/zh";

const id = (c: string) => c.repeat(32);

/** A detail page's wrapper as the store sends it: [record, …, version (13), updated (14), size (15), languages (16), …]. */
function wrapper(man: unknown, extra: Record<number, unknown> = {}) {
  const rec: unknown[] = Array(20).fill(null);
  Object.assign(rec, { 0: id("a"), 2: "Ad Blocker", 3: 4.5, 4: 100, 14: 5000, 18: typeof man === "string" ? man : JSON.stringify(man) });
  const o: unknown[] = Array(40).fill(null);
  Object.assign(o, {
    0: rec, 10: ["x@example.com", null, null, null, 1, "Blocker Team", null, null, null, null, "pub1"], 13: "1.2.0", 14: [1797617683, 0], 15: "8.98MiB",
    16: ["English", "Deutsch"], 22: [[id("b"), "", "Other"], [id("c"), "", "Third"], ["not an id"]], 26: "https://example.com/help", 27: "116", 33: "https://example.com/privacy",
    ...extra,
  });
  return o;
}

test("a detail page's rest: version, size, languages, what the manifest asks for, related, links", () => {
  const o = wrapper({ manifest_version: 3, permissions: ["tabs", "storage", "https://*.example.com/*"], host_permissions: ["https://a.com/*"],
    optional_permissions: ["downloads"], content_scripts: [{ matches: ["https://b.com/*", "https://a.com/*"] }] });
  expect(details(o, o[0] as unknown[])).toEqual({
    version: "1.2.0", size: "8.98MiB", langs: 2, mv: 3, perms: ["storage", "tabs"], hosts: ["https://*.example.com/*", "https://a.com/*", "https://b.com/*"],
    optional: ["downloads"], related: [id("b"), id("c")], minChrome: "116", support: "https://example.com/help", privacy: "https://example.com/privacy", iap: false,
  });
});

test("parseItems puts them on the page's own extension", () => {
  const o = wrapper({ manifest_version: 2, permissions: ["<all_urls>", "cookies"] });
  const html = `AF_initDataCallback({key: 'ds:0', hash: '1', data:${JSON.stringify(o)}, sideChannel: {}});`;
  const x = parseItems(html).get(id("a"))!;
  expect(x.more?.mv).toBe(2);
  expect(x.more?.hosts).toEqual(["<all_urls>"]);
  expect(x.pub).toEqual({ id: "pub1", name: "Blocker Team" });
});

test("odd values are left out, not kept", () => {
  const o = wrapper("not json", { 15: "big", 26: "javascript:alert(1)", 27: "latest" });
  const d = details(o, o[0] as unknown[]);
  expect([d.size, d.support, d.minChrome, d.mv]).toEqual([null, null, null, null]);
  expect(d.perms).toEqual([]);
  const many = wrapper({ host_permissions: Array.from({ length: 300 }, (_, i) => `https://s${i}.com/*`) });
  expect(details(many, many[0] as unknown[]).hosts.length).toBe(HOSTS_MAX);
});

test("in-app purchases: the mark, no mark, and a page that ends before it", () => {
  const read = (o: unknown[]) => details(o, o[0] as unknown[]).iap;
  expect([read(wrapper({}, { 34: 1 })), read(wrapper({})), read(wrapper({}).slice(0, 30)), read(wrapper({}, { 34: "x" }))]).toEqual([true, false, null, null]);
});

test("D1 keeps the latest in-app purchase mark; a line from before there was one changes nothing", async () => {
  const d = db(), iap = async () => (await itemPage(d, id("a")))!.iap;
  for (const s of upsertSql([[id("a"), "Ad Blocker", 5000, 4.5, 10, "", "", "", "", "pub1", "", "2026-12-21"]])) d.run(s);
  const { iap: _, ...old } = line({});
  d.run(detailsSql("2026-12-22", [old as DetailLine]).join("\n"));
  expect(await iap()).toBeNull();
  d.run(detailsSql("2026-12-25", [line({ iap: true })]).join("\n"));
  expect(await iap()).toBe(true);
  d.run(detailsSql("2026-12-24", [line({ iap: false })]).join("\n")); // an older day run late
  expect(await iap()).toBe(true);
  d.run(detailsSql("2026-12-26", [line({ iap: false })]).join("\n"));
  expect(await iap()).toBe(false);
});

test("a manifest with comments still reads", () => {
  expect(manifest(`{\n  // the name\n  "manifest_version": 3 /* three */\n}`)).toEqual({ manifest_version: 3 });
});

function db(): Db & { run(sql: string): void } {
  const d = new Database(":memory:");
  d.exec(SCHEMA);
  d.exec(ITEMS_SCHEMA);
  return {
    run: (sql) => d.exec(sql),
    prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }),
  };
}

const line = (x: Partial<DetailLine>): DetailLine => ({
  id: id("a"), version: "1.0", size: "1MiB", langs: 1, mv: 3, perms: ["storage"], hosts: [], optional: [], related: [id("b"), id("z")],
  minChrome: null, support: null, privacy: null, iap: null, rating: 4.5, ratings: 10, pubName: "Team", name: "Ad Blocker", summary: null, ...x,
});

test("D1 keeps the latest details, a change when the version, permissions or sites differ, and ratings when their number moves", async () => {
  const d = db();
  for (const s of upsertSql([[id("a"), "Ad Blocker", 5000, 4.5, 10, "", "", "", "", "pub1", "", "2026-12-21"], [id("b"), "Other", 90, null, null, "", "", "", "", "", "", "2026-12-21"]])) d.run(s);
  d.run(detailsSql("2026-12-01", [line({})]).join("\n"));
  d.run(detailsSql("2026-12-10", [line({ version: "1.1", perms: ["storage", "tabs"], ratings: 10 })]).join("\n"));
  d.run(detailsSql("2026-12-10", [line({ version: "1.1", perms: ["storage", "tabs"], ratings: 10 })]).join("\n")); // the same day again: nothing more
  d.run(detailsSql("2026-12-20", [line({ version: "1.1", perms: ["storage", "tabs"], hosts: ["<all_urls>"], ratings: 25 })]).join("\n"));
  const p = (await itemPage(d, id("a")))!;
  expect(p.details).toMatchObject({ version: "1.1", perms: ["storage", "tabs"], hosts: ["<all_urls>"], pubName: "Team", read: "2026-12-20" });
  expect(p.changes.map((c) => [c.day, c.kind])).toEqual([["2026-12-20", "hosts"], ["2026-12-10", "perms"], ["2026-12-10", "version"]]);
  expect(p.ratings.map((r) => [r.day, r.ratings])).toEqual([["2026-12-01", 10], ["2026-12-20", 25]]);
  expect(p.related.map((x) => x.name)).toEqual(["Other"]); // the one never read is left out
  // an older day run late does not replace newer details
  d.run(detailsSql("2026-12-05", [line({ version: "0.9" })]).join("\n"));
  expect((await itemPage(d, id("a")))!.details?.version).toBe("1.1");
  // taken out on request: its details go too
  d.run(removedSql([id("a")]).join("\n"));
  expect(await itemPage(d, id("a"))).toBeNull();
});

test("a new name or summary is a change once, however the page was read, and items keeps the new one", async () => {
  const d = db();
  for (const s of upsertSql([[id("a"), "Ad Blocker", 5000, 4.5, 10, "", "", "", "", "pub1", "Blocks ads", "2026-12-01"]])) d.run(s);
  const day = (n: string, x: Partial<DetailLine>) => d.run(detailsSql(n, [line({ summary: "Blocks ads", ...x })]).join("\n"));
  day("2026-12-02", {});
  day("2026-12-03", { name: "Ad Blocker's Best", summary: "Blocks ads and trackers" });
  day("2026-12-03", { name: "Ad Blocker's Best", summary: "Blocks ads and trackers" });
  day("2026-12-04", { name: "Ad Blocker's Best", summary: "Blocks ads and trackers" });
  day("2026-12-05", { name: null, summary: null }); // not read: no change, and nothing lost
  const p = (await itemPage(d, id("a")))!;
  expect(p.changes).toEqual([
    { day: "2026-12-03", kind: "name", before: "Ad Blocker", after: "Ad Blocker's Best" },
    { day: "2026-12-03", kind: "summary", before: "Blocks ads", after: "Blocks ads and trackers" },
  ]);
  expect([p.item.name, p.item.summary, p.item.read]).toEqual(["Ad Blocker's Best", "Blocks ads and trackers", "2026-12-01"]);
  // an older day run again late says nothing
  day("2026-12-02", {});
  expect((await itemPage(d, id("a")))!.changes.filter((c) => c.kind === "name")).toHaveLength(1);
  expect(zh(changeText("name", "A", "B"))).toBe("名字从“A”改为“B”");
});

test("the users around a change: the last count read by each day, nothing before the first or past the last reading", () => {
  const h = [{ day: "2026-12-01", users: 100 }, { day: "2026-12-10", users: 200 }, { day: "2026-12-16", users: 260 }];
  expect(around(h, "2026-12-10", "2026-12-20")).toEqual([100, 200, 260]);
  expect(around(h, "2026-12-05", "2026-12-20")).toEqual([null, 100, 200]);
  expect(around(h, "2026-12-15", "2026-12-20")).toEqual([100, 200, null]);
});

test("without the new tables: no details, nothing else breaks", async () => {
  const d = new Database(":memory:");
  d.exec(ITEMS_SCHEMA.split(";").filter((s) => !/EXISTS (details|changes|ratings) /.test(s)).join(";"));
  for (const s of upsertSql([[id("a"), "Ad Blocker", 5000, 4.5, 10, "", "", "", "", "", "", "2026-12-21"]])) d.exec(s);
  const p = (await itemPage({ prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) }, id("a")))!;
  expect([p.details, p.changes, p.ratings, p.related]).toEqual([null, [], [], []]);
});

test("details.jsonl: bad lines are skipped", () => {
  expect(parseDetails(`${JSON.stringify(line({}))}\n{cut\n{"id":"nope"}\n`).map((x) => x.id)).toEqual([id("a")]);
});

test("the page's words for permissions, sites and changes", () => {
  expect(siteAccess(["https://*/*"])).toEqual({ all: true, sites: [] });
  expect(siteAccess(["https://a.com/x/*", "*://b.org/*", "https://a.com/*"])).toEqual({ all: false, sites: ["a.com", "b.org"] });
  expect(permRows(["storage", "zzz", "tabs"]).map((r) => [r.name, r.wide])).toEqual([["tabs", true], ["storage", false], ["zzz", false]]);
  expect(changeText("version", "1.0", "1.1")).toBe("Version 1.0 to 1.1");
  expect(changeText("perms", '["a","b"]', '["b","c"]')).toBe("Added permissions: c. Removed permissions: a");
  expect(zh("Added permissions: c. Removed permissions: a")).toBe("新增权限：c。移除权限：a");
  expect(zh("Version 1.0 to 1.1")).toBe("版本 1.0 改为 1.1");
  expect(zh("See the address and title of every tab")).toBe("查看每个标签页的地址和标题");
  expect(zh("needs Chrome 116 or later")).toBe("需要 Chrome 116 或更高版本");
});

test("no statement is longer than D1 takes, whatever the manifests ask for", () => {
  const id = (n: number) => "a".repeat(29) + [n >> 8, (n >> 4) & 15, n & 15].map((x) => String.fromCharCode(97 + x)).join("");
  const sites = (n: number) => Array.from({ length: n }, (_, i) => `https://a-rather-long-name-${i}.example.com/*`);
  const lines = Array.from({ length: 120 }, (_, i) => ({ ...line({ hosts: sites(HOSTS_MAX) }), id: id(i) }));
  lines.push({ ...line({ optional: sites(9000), related: ["it's"] }), id: id(300) });
  const sql = detailsSql("2026-12-26", lines);
  for (const s of sql) expect(Buffer.byteLength(s)).toBeLessThan(100_000);
  expect(STATEMENT_BYTES).toBeLessThan(100_000);
  const d = new Database(":memory:");
  d.run(SCHEMA + ITEMS_SCHEMA);
  d.run(sql.join("\n"));
  const kept = d.query("SELECT id, hosts, optional FROM details").all() as { id: string; hosts: string; optional: string }[];
  expect(kept.length).toBe(121);
  expect(JSON.parse(kept.find((k) => k.id === id(5))!.hosts)).toEqual(sites(HOSTS_MAX));
  const cut = JSON.parse(kept.find((k) => k.id === id(300))!.optional) as string[]; // so many sites that one row would be too long: the first of them
  expect(cut).toEqual(sites(9000).slice(0, cut.length));
  expect(cut.length).toBeGreaterThan(100);
});
