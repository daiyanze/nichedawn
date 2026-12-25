// New extensions that look like one on My extensions: what counts, the page, the mark "not a copy", the conditions and the scheduled mail.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { lateFiles, lookalikes, type Late, type Own } from "../src/alike";
import { readAlikeSet } from "../src/alikeset";
import { ITEMS_SCHEMA } from "../src/backfill";
import { ALIKE, LIMITS, LIST } from "../src/config";
import type { Db } from "../src/items";
import type { AdminAlike, AlikePage, AlikeSet } from "../src/me";
import { REMOVED_SCHEMA } from "../src/removed";
import { sendWeekly, type WeeklyEnv } from "../src/weeklymail";
import { zh } from "../web/shell/zh";
import { site } from "./help/site";

const id = (c: string) => c.repeat(32), TODAY = "2026-12-25", first = ALIKE.first;
type New = { id: string; name: string; users?: number | null; day?: string; pub?: string | null; says?: string };
const SAYS = "Write notes on any page and find them again by date or colour";
/** The files as the build writes them. `crowd`: others in the store, launched long ago, with these names. */
const files = (list: New[], crowd: string[] = []): Late[][] => {
  const at = (day: string) => Date.parse(day) / 1000, says = new Map(list.map((x) => [x.id, x.says ?? SAYS]));
  return lateFiles([...list.map((x) => ({ id: x.id, name: x.name, users: x.users ?? null, created: at(x.day ?? "2026-12-20"), pub: x.pub ? { id: x.pub, name: null } : null })),
    ...crowd.map((name, i) => ({ id: `c${i}`, name, users: 1, created: at("2020-01-01"), pub: null }))], (i) => says.get(i), TODAY);
};
const own = (more: Partial<Own> = {}): Own => ({ id: id("a"), name: "Zorbnote", summary: SAYS, publisher: "me", created: "2025-01-01", ...more });
const look = async (list: New[], o: { own?: Partial<Own>; set?: Partial<AlikeSet>; crowd?: string[]; out?: string[] } = {}) =>
  (await lookalikes([own(o.own)], files(list, o.crowd).map((f) => async () => f), { ...first, ...o.set }, TODAY, new Set(o.out))).get(id("a")) ?? [];

describe("what counts", () => {
  test("a close name and a close description, both", async () => {
    const [hit] = await look([{ id: id("b"), name: "Zorbnote Pro", users: 3 }]);
    expect(hit).toEqual({ id: id("b"), name: "Zorbnote Pro", summary: SAYS, users: 3, created: "2026-12-20", how: "word", n: 1, alike: 100 });
    expect((await look([{ id: id("b"), name: "Zorbnote" }, { id: id("c"), name: "Zorbnotte" }, { id: id("d"), name: "Zorbnote: Page Notes" }])).map((h) => h.how).sort()).toEqual(["letter", "same", "same"]);
    expect(await look([{ id: id("b"), name: "Zorbnote", says: "Turns your cursor into a rainbow cat" }, { id: id("c"), name: "Page Memo" }, { id: id("d"), name: "Zorbnote For Very Busy Teams" }])).toEqual([]);
  });
  test("not their own, not an older one, not one taken off the site, not one from before the days set", async () => {
    expect(await look([{ id: id("b"), name: "Zorbnote", pub: "me" }, { id: id("a"), name: "Zorbnote" }, { id: id("c"), name: "Zorbnote", day: "2026-11-24" }, { id: id("d"), name: "Zorbnote" }], { out: [id("d")] })).toEqual([]);
    expect(await look([{ id: id("b"), name: "Zorbnote" }], { own: { created: "2026-12-20" } })).toEqual([]);
    expect(await look([{ id: id("b"), name: "Zorbnote" }], { own: { summary: null } })).toEqual([]);
    expect(await look([{ id: id("c"), name: "Zorbnote", day: "2026-11-24" }], { set: { days: 60 } })).toHaveLength(1);
  });
  test("a name of common words takes descriptions that are more alike", async () => {
    const crowd = Array.from({ length: 3 }, (_, i) => `Video Downloader ${i}x`), half = "Write notes on any page, share with friends, print", o = { own: { name: "Video Downloader" }, set: { common: 3 } };
    expect((await look([{ id: id("b"), name: "Video Downloader", says: half }], o)).length).toBe(1);
    expect(await look([{ id: id("b"), name: "Video Downloader", says: half }], { ...o, crowd })).toEqual([]);
    expect(await look([{ id: id("b"), name: "Video Downloader" }], { ...o, crowd })).toHaveLength(1);
    // the word that is only theirs does not make the name a rare one
    expect(await look([{ id: id("b"), name: "Fetchly Video Downloader", says: half }], { ...o, crowd })).toEqual([]);
  });
});

test("conditions that make no sense are refused, in both languages", () => {
  expect(readAlikeSet({ ...first, more: 1 })).toEqual(first);
  for (const bad of [null, { ...first, on: 1 }, { ...first, days: 61 }, { ...first, words: 1.5 }, { ...first, alike: 0 }]) { const said = readAlikeSet(bad); expect(typeof said).toBe("string"); expect(zh(said as string)).not.toBe(said as string); }
});

/** A site whose store has Ann's extension A, Bob's Z, and `list` as the new ones. */
async function start(list: New[]) {
  const d = new Database(":memory:"), DB: Db = { prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) };
  d.exec(ITEMS_SCHEMA + REMOVED_SCHEMA);
  for (const [i, name] of [["a", "Zorbnote"], ["z", "Quibble Meter"]]) d.query("INSERT INTO items (id, name, users, created, read, summary, publisher) VALUES (?, ?, 50, '2025-01-01', '2026-12-24', ?, ?)").run(id(i), name, SAYS, i);
  const parts = files(list), data: Record<string, unknown> = { "/data/names/index.json": { day: TODAY, late: ALIKE.shards }, "/data/index/terms.json": {}, ...Object.fromEntries(parts.map((p, k) => [`/data/names/late-${k}.json`, p])) };
  const ASSETS = { fetch: async (r: Request) => { const x = data[new URL(r.url).pathname]; return x ? Response.json(x) : new Response("<html>shell</html>", { headers: { "Content-Type": "text/html" } }); } } as unknown as Fetcher;
  const s = site({ DB, ASSETS, RESEND_KEY: "k" }), ann = s.browser(), boss = s.browser();
  await ann.byCode("ann@x.test"); await boss.byCode("boss@x.test");
  expect((await ann.ask("/api/account/mine-add", { body: { item: id("a") } })).status).toBe(200);
  const page = () => ann.json<AlikePage>("/api/mine/alike"), pass = (other: string, on = true, who = ann) => who.ask("/api/account/mine-pass", { body: { item: id("a"), other, on } });
  const read = async <T>(path: string, fallback: T) => (data[path] as T) ?? fallback;
  return { s, d, ann, boss, page, pass, read };
}

test("only their own list; one marked as no copy moves away and can come back; all goes with the extension", async () => {
  const t = await start([{ id: id("b"), name: "Zorbnote Pro" }, { id: id("c"), name: "Quibble Meter" }]);
  expect((await t.s.browser().ask("/api/mine/alike")).status).toBe(401);
  expect(await t.page()).toMatchObject({ on: true, day: TODAY, days: 30, list: { [id("a")]: { hits: [{ id: id("b") }], more: 0, passed: [] } } });
  expect(Object.keys((await t.page()).list)).toEqual([id("a")]);
  expect(await t.boss.json<AlikePage>("/api/mine/alike")).toMatchObject({ list: {} });
  // nobody marks for a list that is not theirs, nor something that is no extension
  expect([(await t.pass(id("b"), true, t.boss)).status, (await t.pass("x")).status]).toEqual([400, 400]);
  expect((await t.pass(id("b"))).status).toBe(200);
  expect((await t.page()).list[id("a")]).toMatchObject({ hits: [], passed: [{ id: id("b") }] });
  await t.pass(id("b"), false);
  expect((await t.page()).list[id("a")]).toMatchObject({ hits: [{ id: id("b") }], passed: [] });
  await t.pass(id("b"));
  await t.ann.ask("/api/account/mine-drop", { body: { item: id("a") } });
  expect([await t.page(), t.s.rows("SELECT * FROM mine_alike")]).toMatchObject([{ list: {} }, []]);
  // the files hold numbers of the whole store
  expect((await t.ann.ask("/data/names/late-0.json")).status).toBe(404);
});

test("an account that is deleted takes its marks along", async () => {
  const t = await start([{ id: id("b"), name: "Zorbnote" }]);
  await t.pass(id("b"));
  expect((await t.ann.ask("/api/account/delete", { body: {} })).status).toBe(200);
  expect(t.s.rows("SELECT * FROM mine_alike")).toEqual([]);
});

test("a list is as long as every other", async () => {
  const t = await start(Array.from({ length: LIST.rows + 2 }, (_, i) => ({ id: `${"b".repeat(30)}${"abcdefghijklmnop"[i >> 4]}${"abcdefghijklmnop"[i & 15]}`, name: "Zorbnote" })));
  const x = (await t.page()).list[id("a")];
  expect([x.hits.length, x.more]).toEqual([LIST.rows, 2]);
});

test("an administrator sets what counts, sees how many there would be, and can turn it off", async () => {
  const t = await start([{ id: id("b"), name: "Zorbnote Pro" }]), AT = "/api/admin/alike", set = { ...first, words: 0 };
  expect((await t.ann.ask(AT)).status).toBeGreaterThanOrEqual(403);
  expect(await t.boss.json<AdminAlike>(AT)).toMatchObject({ set: first, at: null, count: { own: 1, with: 1, hits: 1 } });
  expect(await t.boss.json<AdminAlike>(`${AT}-try`, { body: set })).toEqual({ count: { own: 1, with: 0, hits: 0 } } as never);
  expect(Object.keys((await t.page()).list)).toHaveLength(1);
  expect((await t.boss.ask(AT, { body: { ...set, days: 0 } })).status).toBe(400);
  expect(await t.boss.json<AdminAlike>(AT, { body: set })).toMatchObject({ set, at: expect.any(Number) });
  expect((await t.page()).list).toEqual({});
  await t.boss.ask(AT, { body: { ...first, on: false } });
  expect(await t.page()).toMatchObject({ on: false, list: {} });
});

test("the scheduled mail tells of each once, and not of one marked as no copy", async () => {
  const t = await start([{ id: id("b"), name: "Zorbnote Pro", users: 7 }, { id: id("c"), name: "Zorbnote" }]), MONDAY = Date.parse("2026-12-28T00:00:00Z"), DAY = 86400_000;
  expect((await t.ann.ask("/api/account/weekly", { body: { on: true } })).status).not.toBe(500);
  t.s.raw.exec(`INSERT OR REPLACE INTO settings (key, value, at) VALUES ('rules', '${JSON.stringify({ on: false, features: LIMITS.first, off: [] })}', 0), ('weekly', '{"name":"Dana Works","address":"1-2-3 Sample"}', 0), ('weekly-plan', '{"every":7,"first":"2026-12-21","hour":9}', 0)`);
  t.s.raw.exec("INSERT OR REPLACE INTO weekly (user_id, at, week, every) SELECT id, 1, '2026-12-21', 7 FROM user WHERE email = 'ann@x.test'");
  await t.pass(id("c"));
  const out: { subject: string; text: string }[] = [], post = (async (_: string, init: RequestInit) => { out.push(JSON.parse(String(init.body))); return Response.json({ id: "1" }); }) as unknown as typeof fetch;
  const env = { ...t.s.env, ACCOUNTS: { ...t.s.env.ACCOUNTS! } } as WeeklyEnv, run = (now: number) => sendWeekly(env, t.read, now, post);
  expect(await run(MONDAY)).toBe(1);
  expect(out[0].subject).toStartWith("Zorbnote Pro: new, much like your Zorbnote");
  expect(out[0].text).toContain(`https://chromewebstore.google.com/detail/x/${id("b")}`);
  expect(out[0].text).not.toContain(id("c"));
  expect(out[0].text).not.toMatch(/\bcopy of\b/);
  expect(await run(MONDAY + 7 * DAY)).toBe(0);
  // it stays on the page
  expect((await t.page()).list[id("a")].hits).toHaveLength(1);
});
