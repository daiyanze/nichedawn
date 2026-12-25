// Many users and few ratings: which extensions the build keeps, which of them the conditions let through, what is said, and where it shows.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ITEMS_SCHEMA } from "../src/backfill";
import { FEW } from "../src/config";
import { internal } from "../src/features";
import { countFew, FEW_WHY, fewFile, fewIn, fewOf, fewSays } from "../src/few";
import { readFewSet } from "../src/fewset";
import type { Db } from "../src/items";
import type { AdminFew, FewSet } from "../src/me";
import { zh } from "../web/shell/zh";
import { site } from "./help/site";

const id = (c: string) => c.repeat(32), first = FEW.first;
const crowd = (n: number, users: number, nr: number | null, cat: string | null, tag: string) => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}`, users, nr, cat }));
/** 40 of the category tools with 200 ratings each, 40 of another with 1,000, and the ones looked at. */
const STORE = [...crowd(40, 100_000, 200, "tools", "t"), ...crowd(40, 100_000, 1000, "fun", "f"),
  { id: id("a"), users: 100_000, nr: 3, cat: "tools" }, { id: id("b"), users: 100_000, nr: null, cat: "rare" }, { id: id("c"), users: 100_000, nr: 11, cat: "tools" }, { id: id("d"), users: 100_000, nr: 60, cat: "tools" },
  { id: id("e"), users: 900, nr: null, cat: "tools" }, { id: id("g"), users: 90_000_000, nr: 1, cat: "tools" }, { id: id("h"), users: null, nr: null, cat: null }];
const file = fewFile(STORE);

test("an extension is held against its category, and against the store where that has too few", () => {
  expect(fewOf(file, id("a"), first)).toEqual({ users: 100_000, ratings: 3, n: 43, median: 200, store: false });
  // no rating at all counts as none; its category has only itself
  expect(fewOf(file, id("b"), first)).toMatchObject({ ratings: 0, n: 84, store: true });
  // 11 is more than 5% of 200, and nobody is as big as g
  expect([id("c"), id("d"), id("e"), id("g"), id("h"), "constructor"].map((x) => fewOf(file, x, first))).toEqual([null, null, null, null, null, null]);
});

test("the size is half to twice the users", () => {
  const at = (users: number) => fewFile([...crowd(30, users, 100, "x", "n"), { id: id("a"), users: 10_000, nr: 0, cat: "x" }])[id("a")]?.[2] ?? 0;
  expect([4999, 5000, 20_000, 20_001].map(at)).toEqual([0, 31, 31, 0]);
});

test("the conditions decide, and the file holds all that they can let in", () => {
  expect(fewOf(file, id("c"), { ...first, share: 6 })).toMatchObject({ ratings: 11 });
  expect(fewOf(file, id("a"), { ...first, users: 100_001 })).toBeNull();
  expect(fewOf(file, id("a"), { ...first, others: 44 })).toMatchObject({ store: true });
  expect(fewOf(file, id("a"), { ...first, others: 85 })).toBeNull();
  expect(fewOf(file, id("a"), { ...first, on: false })).toBeNull();
  expect(fewOf(null, id("a"), first)).toBeNull();
  expect([countFew(file, first), countFew(file, { ...first, on: false }), countFew(file, { ...first, share: 6 })]).toEqual([2, 2, 3]);
  expect(Object.keys(fewIn(file, [id("a"), id("d")], first)!)).toEqual([id("a")]);
  expect(fewIn(file, [id("d")], first)).toBeNull();
});

test("only figures and the ordinary reason are given, in both languages", () => {
  const a = fewOf(file, id("a"), first)!, b = fewOf(file, id("b"), first)!;
  expect(fewSays(a)).toBe("3 ratings for 100,000 users. The 43 extensions in its category with 50,000 to 200,000 users have a median of 200.");
  expect(zh(fewSays(a))).toBe("100,000 个用户，3 个评分。同类别用户数在 50,000 到 200,000 之间的插件有 43 个，评分数的中位数是 200。");
  expect(zh(fewSays(b))).toStartWith("100,000 个用户，0 个评分。全商店用户数在 ");
  for (const s of [fewSays(a), fewSays(b), FEW_WHY, "Its ratings", "Median at similar users", "median 200", "Few is usual for", "Company installs", "School installs", "Bundled software", "What is compared"]) {
    expect(zh(s)).toMatch(/[一-龥]/);
    expect(`${s} ${zh(s)}`).not.toMatch(/fake|suspicious|bought|inflated|spam|刷|造假|可疑|异常/i);
  }
});

test("conditions that make no sense are refused, in both languages", () => {
  expect(readFewSet({ ...first, more: 1 })).toEqual(first);
  for (const bad of [null, { ...first, on: 1 }, { ...first, users: 999 }, { ...first, share: 21 }, { ...first, share: 1.5 }, { ...first, others: 9 }]) { const said = readFewSet(bad); expect(typeof said).toBe("string"); expect(zh(said as string)).not.toBe(said as string); }
});

/** A site whose store has extension A, the biggest of the term "zorb note". */
async function start() {
  const d = new Database(":memory:"), DB: Db = { prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) };
  d.exec(ITEMS_SCHEMA);
  for (const c of ["a", "d"]) d.query("INSERT INTO items (id, name, users, read) VALUES (?, 'Zorb Note', 100000, '2026-12-24')").run(id(c));
  const data: Record<string, unknown> = { "/data/index/few.json": file, "/data/index/terms.json": { "zorb note": { "2026-12-24": [1, 1, 1, 0, "S", 1, 2] } }, "/data/runs/2026-12-24/briefs.json": { "zorb note": { term: "zorb note", rivals: [{ id: id("a") }, { id: id("d") }] } } };
  const ASSETS = { fetch: async (r: Request) => { const x = data[new URL(r.url).pathname]; return x ? Response.json(x) : new Response("<html>shell</html>", { headers: { "Content-Type": "text/html" } }); } } as unknown as Fetcher;
  const kept = new Map<string, Response>();
  (globalThis as { caches?: unknown }).caches = { default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, v: Response) => { kept.set(r.url, v); } } };
  const s = site({ DB, ASSETS }), ann = s.browser(), boss = s.browser();
  await ann.byCode("ann@x.test"); await boss.byCode("boss@x.test");
  return { ann, boss };
}

test("it goes out with the extension and with the term, and an administrator sets when", async () => {
  const { ann, boss } = await start(), AT = "/api/admin/few", item = (c: string) => ann.json<{ few: unknown }>(`/api/item?id=${id(c)}`), term = () => ann.json<{ few: unknown }>("/api/term?t=zorb%20note");
  const few = fewOf(file, id("a"), first)!;
  expect([(await item("a")).few, (await item("d")).few, (await term()).few]).toEqual([few, null, { [id("a")]: few }]);
  expect((await ann.ask(AT)).status).toBeGreaterThanOrEqual(403);
  expect(await boss.json<AdminFew>(AT)).toMatchObject({ set: first, at: null, count: 2 });
  const set: FewSet = { ...first, share: 1 };
  expect(await boss.json<AdminFew>(`${AT}-try`, { body: set })).toEqual({ count: 1 } as never);
  expect((await item("a")).few).toEqual(few);
  expect((await boss.ask(AT, { body: { ...set, share: 0 } })).status).toBe(400);
  expect(await boss.json<AdminFew>(AT, { body: set })).toMatchObject({ set, at: expect.any(Number), count: 1 });
  // at once, although an answer is kept for an hour
  expect([(await item("a")).few, (await term()).few]).toEqual([null, null]);
  // the file holds numbers of the whole store
  expect(internal("/data/index/few.json")).toBe(true);
});
