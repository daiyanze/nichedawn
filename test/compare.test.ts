// A few extensions side by side: what the Worker answers, what counts as a use, and the in-app purchase mark in the list of all.
import { Database } from "bun:sqlite";
import { beforeEach, describe, expect, test } from "bun:test";
import { detailsSql, SCHEMA } from "../scripts/d1";
import { ITEMS_SCHEMA, upsertSql } from "../src/backfill";
import { allBoard } from "../src/boards";
import { compare, COMPARE_MAX, compareIds, type Comparison } from "../src/compare";
import { FEATURES } from "../src/features";
import type { Db } from "../src/items";
import type { DetailLine } from "../src/pipeline";
import type { Limits, Rules } from "../src/me";
import { site } from "./help/site";

const id = (c: string) => c.repeat(32), TODAY = "2026-12-24";
const line = (c: string, x: Partial<DetailLine>): DetailLine => ({
  id: id(c), version: "1.0", size: "1MiB", langs: 1, mv: 3, perms: ["storage"], hosts: [], optional: [], related: [], minChrome: null, support: null, privacy: null, iap: false, rating: 4.5, ratings: 10, pubName: "Team", name: null, summary: null, ...x,
});
function scan(schema = ITEMS_SCHEMA): Db {
  const d = new Database(":memory:");
  d.exec(SCHEMA);
  d.exec(schema);
  const item = (c: string, name: string, users: number) => [id(c), name, users, 4.5, 10, "Tools", "2026-01-02", "2026-11-03", "", "pub" + c, "", "2026-12-20"];
  for (const s of upsertSql([item("a", "Tabs Saver", 5000), item("b", "Tabs Keeper", 900), item("c", "Tabs Sorter", 70), item("d", "Notes", 60)])) d.exec(s);
  d.exec(`INSERT INTO users VALUES ('${id("a")}','2026-11-20',4000),('${id("a")}','2026-12-20',5000),('${id("a")}','2024-01-01',5); INSERT INTO items_gone VALUES ('${id("b")}','2026-12-22'); INSERT INTO days (day) VALUES ('2026-12-23')`);
  return { prepare: (q) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(q).all(...(v as string[])) as T[] }) }) }), exec: (s: string) => d.exec(s) } as Db & { exec(s: string): void };
}
const known = (d: Db) => (d as Db & { exec(s: string): void }).exec(detailsSql("2026-12-20", [line("a", { iap: true, perms: ["storage", "tabs"] }), line("b", {})]).join("\n"));

test("the ids of an address: each once, five at most, nothing else", () => {
  expect(compareIds(`${id("b")}, ${id("a")},x,${id("b")}`)).toEqual([id("b"), id("a")]);
  expect(compareIds([..."abcdefg"].map(id).join(",")).length).toBe(COMPARE_MAX);
});

test("side by side, in the order asked, each with its own readings and details", async () => {
  const d = scan();
  known(d);
  const got = await compare(d, [id("b"), id("a"), id("p"), id("c")].join(","), TODAY);
  expect([got.items.map((x) => x.item.name), got.missing, got.similar]).toEqual([["Tabs Keeper", "Tabs Saver", "Tabs Sorter"], [id("p")], []]);
  const [b, a, c] = got.items;
  expect([b.gone, a.gone]).toEqual(["2026-12-22", null]);
  expect([a.month?.gain, a.history.length, a.latest?.users]).toEqual([1000, 2, 5000]); // the reading of 2024 is out of the charts
  expect([a.details?.perms, c.details]).toEqual([["storage", "tabs"], null]);
  expect([a.iap, b.iap, c.iap]).toEqual([true, false, null]);
  await expect(compare(d, "x", TODAY)).rejects.toThrow("ids");
});

test("one alone comes with what is like it", async () => {
  expect((await compare(scan(), id("a"), TODAY)).similar.map((x) => x.name)).toEqual(["Tabs Keeper", "Tabs Sorter"]);
});

test("the list of all says yes, no or unknown, filters by it and counts each", async () => {
  const d = scan();
  known(d);
  const b = await allBoard(d);
  expect(b.rows.map((r) => r.iap)).toEqual(["yes", "no", "unknown", "unknown"]);
  expect(b.facets.iap).toEqual([["yes", 1], ["no", 1], ["unknown", 2]]);
  expect(b.facets.category).toEqual([["Tools", 4]]);
  for (const [v, n] of b.facets.iap) expect([v, (await allBoard(d, { filter: { iap: v } })).matched]).toEqual([v, n]);
});

test("a database from before the mark: all unknown, no error", async () => {
  const d = scan(ITEMS_SCHEMA.replace(/CREATE TABLE IF NOT EXISTS iap [^;]+;/, ""));
  expect((await compare(d, `${id("a")},${id("b")}`, TODAY)).items.map((x) => x.iap)).toEqual([null, null]);
  expect((await allBoard(d)).facets.iap).toEqual([["unknown", 4]]);
});

describe("through the Worker", () => {
  beforeEach(() => {
    const kept = new Map<string, Response>();
    (globalThis as { caches?: unknown }).caches = { default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, v: Response) => { kept.set(r.url, v); } } };
  });
  const at = (...c: string[]) => `/api/compare?ids=${c.map(id).join(",")}`;
  async function start(over: Partial<Rules> = {}) {
    const DB = scan(), s = site({ LOGIN: "try", DB }), boss = s.browser(), ann = s.browser();
    await boss.byCode("boss@x.test");
    await ann.byCode("ann@x.test");
    const features = Object.fromEntries(FEATURES.map((f) => [f, { visitor: null, member: null, pro: null } as Limits])) as Rules["features"];
    features.compare = { visitor: 0, member: 2, pro: 5 };
    expect((await boss.ask("/api/admin/limits", { body: { on: true, features, off: [], ...over } })).status).toBe(200);
    return { s, ann, out: s.browser() };
  }
  test("a set of two or more is one use, picking from one is none, and the rows of both count", async () => {
    const { s, ann, out } = await start();
    expect((await out.ask(at("a", "b"))).status).toBe(401);
    expect((await ann.json<Comparison>(at("a"))).similar.length).toBe(2);
    for (const c of [["a", "b"], ["a", "b", "c"]]) expect((await ann.ask(at(...c))).status).toBe(200);
    expect((await ann.ask(at("a", "c"))).status).toBe(429);
    expect((await ann.ask(at("a"))).status).toBe(200);
    expect(s.rows("SELECT feature, n FROM feature_uses WHERE feature IN ('compare', 'rows') ORDER BY feature")).toEqual([{ feature: "compare", n: 2 }, { feature: "rows", n: 3 + 2 + 3 + 3 }]);
  });
  test("stopped, it is there for nobody", async () => {
    const { ann } = await start({ off: ["compare"] });
    expect([(await ann.ask(at("a", "b"))).status, (await ann.ask(at("a"))).status]).toEqual([403, 403]);
  });
});
