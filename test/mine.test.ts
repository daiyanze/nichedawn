// My extensions and the listing check, through the Worker. No network: the store is answered here.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readUsers, SCHEMA } from "../scripts/d1";
import { ITEMS_SCHEMA } from "../src/backfill";
import { LIMITS, LISTING, MINE } from "../src/config";
import type { Db } from "../src/items";
import { cleanWords } from "../src/listing";
import type { AdminListing, ListingPage, ListPeers, ListSet, MinePage } from "../src/me";
import { comparison, notesOf, uses, type Side } from "../src/notes";
import { MINE_SQL, standing } from "../src/mine";
import { evidence, findTerms } from "../src/pipeline";
import { REMOVED_SCHEMA } from "../src/removed";
import { DirStore } from "../src/store";
import { site } from "./help/site";

const id = (c: string) => c.repeat(32), A = id("a"), B = id("b"), NEW = id("n"), LINK = `https://chromewebstore.google.com/detail/x/${A}`;
const day = (ago: number) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);

function start(store: (id: string) => Response = () => new Response("", { status: 404 })) {
  // one that keeps nothing: another test file may have left a real one, which would remember that the store was busy
  (globalThis as { caches?: unknown }).caches = { default: { match: async () => undefined, put: async () => {} } };
  const d = new Database(":memory:");
  d.exec(SCHEMA + ITEMS_SCHEMA + REMOVED_SCHEMA);
  const put = (i: string, name: string, users: number | null, ago = 20, more: { summary?: string; pub?: string; cat?: string } = {}) =>
    d.query("INSERT INTO items (id, name, users, created, read, summary, publisher, category) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(i, name, users, day(ago), day(1), more.summary ?? null, more.pub ?? null, more.cat ?? "tools");
  put(A, "Tab Sorter", 50, 20, { summary: "Sorts tabs", pub: "me" });
  const DB = { prepare: (sql: string) => ({ bind: (...v: unknown[]) => ({ all: async () => ({ results: d.query(sql).all(...(v as string[])) }) }) }) } as unknown as Db;
  const s = site({ DB }), accounts = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => { const m = String(i instanceof Request ? i.url : i).match(/chromewebstore\.google\.com\/detail\/x\/([a-p]{32})/); return m ? store(m[1]) : accounts(i, init); }) as typeof fetch;
  const ann = s.browser(), add = (item: string, term = "") => ann.ask("/api/account/mine-add", { body: { item, term } });
  return { d, s, ann, put, add, mine: () => ann.json<MinePage>("/api/mine") };
}
/** `n` extensions launched `ago` days ago with 1, 2, 3 ... users. */
const crowd = (t: ReturnType<typeof start>, n: number, ago = 20) => { for (let i = 0; i < n; i++) t.put(`${"c".repeat(26)}${String(ago * 1000 + i).padStart(6, "0").replace(/\d/g, (x) => "abcdefghij"[Number(x)])}`, `Other ${i}`, i + 1, ago, { cat: "games" }); };

describe("the standing among those launched at the same time", () => {
  test("counts the ones with fewer, not the ones with as many, and keeps those without a count apart", () => {
    const rows = [{ users: 1, n: 60 }, { users: 5, n: 30 }, { users: 40, n: 10 }, { users: null, n: 25 }];
    expect(standing(rows, 5)).toEqual({ n: 100, uncounted: 25, below: 60, median: 1, top: 5 });
    expect(standing(rows, null).below).toBeNull();
    expect(standing([...rows].reverse(), 1000).below).toBe(100);
  });
  test("says nothing with too few", () => {
    expect(standing([{ users: 1, n: MINE.enough - 1 }], 5)).toEqual({ n: MINE.enough - 1, uncounted: 0, below: null, median: null, top: null });
  });
});

describe("the list", () => {
  test("needs a login, and is each person's own", async () => {
    const t = start();
    expect((await t.ann.ask("/api/mine")).status).toBe(401);
    expect((await t.add(LINK)).status).toBe(401);
    await t.ann.byCode("ann@x.test");
    expect((await t.add(LINK, " Tab  Sorter ")).status).toBe(200);
    expect(await t.mine()).toMatchObject({ most: MINE.pro, list: [{ id: A, name: "Tab Sorter", term: "tab sorter", over: false, win: null, facts: { latest: { users: 50 }, cohort: { n: 0, below: null } } }] });
    const bob = t.s.browser();
    await bob.byCode("bob@x.test");
    expect((await bob.json<MinePage>("/api/mine")).list).toEqual([]);
    await bob.ask("/api/account/mine-drop", { body: { item: A } });
    expect((await t.mine()).list).toHaveLength(1);
    expect((await t.ann.ask("/api/account/mine-drop", { body: { item: A } })).status).toBe(200);
    expect((await t.mine()).list).toEqual([]);
  });
  test("holds as many as the admin page says", async () => {
    const t = start();
    // saved while a login without Pro had a number of its own
    t.s.rows("INSERT INTO settings (key, value, at) VALUES ('rules', ?, 1)", JSON.stringify({ on: true, features: LIMITS.first, holds: { member: 1, pro: 2 } }));
    await t.ann.byCode("ann@x.test");
    t.put(B, "The second", 1, 20);
    expect([(await t.add(A)).status, (await t.add(B)).status]).toEqual([200, 200]);
    t.put(id("c"), "One more", 1, 20);
    const no = await t.add(id("c"));
    expect([no.status, await no.json()]).toEqual([409, { error: "Your list holds 2 at most." }]);
  });
  test("compares with launches within three days, without the ones that left", async () => {
    const t = start();
    crowd(t, 100, 18);
    crowd(t, 40, 40);
    t.put(B, "Gone", 1, 20);
    t.d.query("INSERT INTO items_gone VALUES (?, ?)").run(B, day(0));
    await t.ann.byCode("ann@x.test");
    await t.add(A);
    expect((await t.mine()).list[0].facts!.cohort).toEqual({ from: day(23), to: day(17), n: 100, uncounted: 0, below: 49, median: 50, top: 90, category: null });
  });
  test("it holds only so many; the same one again changes its term", async () => {
    const t = start();
    t.s.rows("INSERT INTO settings (key, value, at) VALUES ('rules', ?, 1)", JSON.stringify({ on: true, features: LIMITS.first, holds: { pro: 1 } }));
    t.put(B, "Second", 1);
    await t.ann.byCode("ann@x.test");
    await t.add(A);
    expect((await t.add(B)).status).toBe(409);
    expect((await t.add(A, "tabs")).status).toBe(200);
    expect((await t.mine()).list.map((x) => x.term)).toEqual(["tabs"]);
    // kept from a time when it held more: still on the list, but nothing is read for it
    t.s.rows(`INSERT INTO mine SELECT user_id, '${B}', '', 'Second', at + 1 FROM mine`);
    expect((await t.mine()).list.map((x) => [x.over, x.facts === null])).toEqual([[false, false], [true, true]]);
  });
  test("one the scan has not read is looked up in the store; a removed one is not taken", async () => {
    const rec = [NEW, "icon", "Just Launched", null, null, "img", "A summary", "", 1, null, null, ["tools"], 1, null, null, 1, "img", [1, 0]];
    const t = start((i) => (i === NEW ? new Response(`<script>AF_initDataCallback({key: 'ds:0', hash: '1', data:${JSON.stringify([rec])}, sideChannel: {}});</script>`) : i === B ? new Response("", { status: 429 }) : new Response("", { status: 404 })));
    await t.ann.byCode("ann@x.test");
    expect((await t.add("nonsense")).status).toBe(400);
    expect((await t.add(id("d"))).status).toBe(404);
    expect((await t.add(B)).status).toBe(503);
    t.d.query("INSERT INTO removed (id, name) VALUES (?, 'x')").run(A);
    expect((await t.add(A)).status).toBe(404);
    expect((await t.add(NEW)).status).toBe(200);
    expect((await t.mine()).list).toMatchObject([{ id: NEW, name: "Just Launched", facts: null }]);
  });
  test("goes with the account, and the scan is told the ids alone", async () => {
    const t = start();
    await t.ann.byCode("ann@x.test");
    await t.add(A);
    expect(t.s.rows<object>(MINE_SQL)).toEqual([{ item: A }]);
    t.s.rows("UPDATE user SET banned = 1");
    expect(t.s.rows(MINE_SQL)).toEqual([]);
    t.s.rows("UPDATE user SET banned = 0");
    expect((await t.ann.ask("/api/account/delete", { body: {} })).status).toBe(200);
    expect(t.s.rows("SELECT item FROM mine")).toEqual([]);
  });
});

describe("the listing check", () => {
  const side = (over: Partial<Side> = {}): Side => ({ name: "Tab Sorter", summary: "Sorts the tabs of a window", langs: 5, perms: ["tabs"], hosts: [], mv: 3, privacy: true, rating: 4.5, ratings: 20, updated: day(10), ...over });
  const them = Array.from({ length: 4 }, () => side()), w = cleanWords("tab").words;
  const states = (me: Side, others = them, twins = 0, set: ListSet = LISTING.first) => Object.fromEntries(notesOf(me, others, w, twins, set, Date.now()).map((n) => [n.id, n.state]));
  test("the words of a term, in any script", () => {
    expect(cleanWords(" GPT-6.1  Export ").words).toEqual(["gpt", "6.1", "export"]);
    expect(cleanWords("翻译").words).toEqual(["翻译"]);
    expect(uses("Sort your tabs", ["tab"])).toBe(true);
    expect(uses("A table", ["tab"])).toBe(false);
    expect(uses("划词翻译", ["翻译"])).toBe(true);
    for (const bad of ["", "a", "a b c d e f g"]) expect(() => cleanWords(bad)).toThrow();
  });
  test("like the others: nothing to do", () => expect(new Set(Object.values(states(side())))).toEqual(new Set(["ok"])));
  test("what stands out, and what Chrome does not take", () => {
    const me = side({ name: "x".repeat(LISTING.nameMax + 1), summary: null, langs: 1, perms: ["history"], hosts: ["<all_urls>"], mv: 2, privacy: false, rating: 3, updated: day(400) });
    expect(states(me, them, 2)).toEqual({ nameLong: "fix", noSummary: "fix", manifest: "fix", twins: "look", name: "look", languages: "look", sites: "look", permissions: "look", privacy: "look", rating: "look", updated: "look" });
  });
  test("a part known of too few of the others is not compared", () => {
    expect(states(side({ langs: 1 }), them.map((x, i) => (i > 1 ? { ...x, langs: null, perms: null } : x)))).not.toHaveProperty("languages");
    expect(states(side(), them.slice(0, 2))).toEqual({});
  });
  test("what counts as few is set by the administrator", () => {
    const me = side({ perms: ["history"], hosts: ["<all_urls>"] }), others = them.map((x, i) => (i ? x : { ...x, perms: ["history"], hosts: ["<all_urls>"] }));
    expect(states(me, others)).toMatchObject({ sites: "look", permissions: "ok" });
    expect(states(me, others, 0, { ...LISTING.first, every: 25, few: 30 })).toMatchObject({ sites: "ok", permissions: "look" });
    expect(states(me, others, 0, { ...LISTING.first, enough: 5 })).toEqual({});
  });
  test("for a draft only the term is sent, and the biggest come back to be compared with", async () => {
    const t = start();
    for (const [i, c] of [...("bcde")].entries()) t.put(id(c), `Tab Tool ${i}`, 1000 * (i + 1), 300, { summary: "For tabs" });
    t.put(id("f"), "Table maker", 9e6);
    const ask = (b: object) => t.ann.ask("/api/listing", { body: b });
    expect((await ask({ term: "tab" })).status).toBe(401);
    await t.ann.byCode("ann@x.test");
    t.s.rows("INSERT INTO settings (key, value, at) VALUES ('rules', ?, 1)", JSON.stringify({ on: true, features: LIMITS.first }));
    const mine = side({ name: "My window helper", summary: "Sorts tabs", langs: 2, privacy: null, rating: null });
    const see = (r: ListPeers) => comparison(mine, r.others, { term: r.term, words: r.words, id: null, read: null, twins: 0 }, LISTING.first, Date.now());
    const r = (await (await ask({ term: "tab" })).json()) as ListPeers;
    expect(r.others.map((x) => x.users)).toEqual([4000, 3000, 2000, 1000, 50]);
    expect(see(r).notes.find((n) => n.id === "name")).toEqual({ id: "name", state: "look", yes: false, n: 5, of: 5 });
    // what the page says when the scan has not read languages and permissions
    expect([see(r).known, see(r).notes.some((n) => n.id === "languages")]).toEqual([0, false]);
    for (const c of "bcd") t.d.query("INSERT INTO details (id, langs, perms, hosts, read) VALUES (?, 9, '[]', '[]', ?)").run(id(c), day(0));
    const full = see((await (await ask({ term: "tab" })).json()) as ListPeers);
    expect([full.known, full.notes.find((n) => n.id === "languages")]).toEqual([3, { id: "languages", state: "look", mine: 2, theirs: 9, of: 3 }]);
    // a check that did not happen is no use, and neither is reading the conditions
    expect((await ask({ term: "" })).status).toBe(400);
    expect(await t.ann.json<ListSet>("/api/listing/set")).toEqual(LISTING.first);
    expect(t.s.rows<object>("SELECT feature, n FROM feature_uses")).toEqual([{ feature: "listing", n: 2 }]);
  });
  test("an administrator sets the conditions", async () => {
    const t = start(), boss = t.s.browser(), AT = "/api/admin/listing", set: ListSet = { ...LISTING.first, others: 3, slow: ["tabs", " tabs", ""], off: ["privacy", "gone"] };
    for (const [i, c] of [...("bcde")].entries()) t.put(id(c), `Tab Tool ${i}`, 1000 * (i + 1));
    await boss.byCode("boss@x.test"); await t.ann.byCode("ann@x.test");
    expect((await t.ann.ask(AT, { body: set })).status).toBeGreaterThanOrEqual(403);
    for (const bad of [{ others: 99 }, { enough: 4 }, { slow: ["<all_urls>"] }, { slowHosts: "x" }, { off: null }, { every: 1.5 }]) expect((await boss.ask(AT, { body: { ...set, ...bad } })).status, JSON.stringify(bad)).toBe(400);
    expect(await boss.json<AdminListing>(AT)).toMatchObject({ at: null, set: LISTING.first });
    expect(await boss.json<AdminListing>(AT, { body: set })).toMatchObject({ at: expect.any(Number), set: { others: 3, slow: ["tabs"], off: ["privacy"] } });
    expect(((await (await t.ann.ask("/api/listing", { body: { term: "tab" } })).json()) as ListPeers).others).toHaveLength(3);
  });
  test("one in the store is not compared with itself; the scan's reading stands in when the store does not answer", async () => {
    const t = start(() => new Response("", { status: 429 }));
    await t.ann.byCode("ann@x.test");
    const r = (await (await t.ann.ask("/api/listing", { body: { term: "tab", item: LINK } })).json()) as ListingPage;
    expect(r).toMatchObject({ id: A, name: "Tab Sorter", read: day(1), others: [] });
  });
});

test("the scan reads them every day, into a file of its own", async () => {
  const dir = await mkdtemp(join(tmpdir(), "mine-")), store = new DirStore(dir), today = "2026-12-22";
  const c = { store, fetchText: async () => "", base: "", day: today, run: "r", mine: [A, B] };
  await store.putText(`snap/${today}.txt`, `${A}\n`);
  await store.putText(`tmp/r/new.txt`, "");
  await findTerms(c, 0);
  // B is not in the store any more
  expect(await store.getText("tmp/r/need.txt")).toBe(A);
  await store.putText("tmp/r/lookup/0.json", JSON.stringify({ ok: true, errors: 0, data: { [A]: { id: A, name: "Tab Sorter", users: 70, created: 1, cat: null, site: null, rating: null, nr: null } } }));
  await evidence(c, 0, 1, { new: 0, gone: 0, ids: 1, fresh: 0, prev: "", sweepErrors: 0 } as never, []);
  expect(JSON.parse((await store.getText(`runs/${today}/mine.json`))!)).toEqual({ [A]: 70 });
  expect((await readUsers(dir, today)).get(A)).toBe(70);
  expect(await Bun.file(".github/workflows/scan.yml").text()).toContain("':!runs/*/mine.json'");
});
