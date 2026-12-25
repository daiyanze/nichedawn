// The rolling re-read's schedule; no network.
import { describe, expect, test } from "bun:test";
import { REFRESH } from "../src/config";
import type { AdminReread, Me, RereadSet } from "../src/me";
import { planRefresh } from "../src/pipeline";
import { due, everyDays, slot } from "../src/refresh";
import { agesOf, lateSays, loadOf, planSays, readRereadSet, setFrom, tooMuch, withReread } from "../src/reread";
import type { Store } from "../src/store";
import { zh } from "../web/shell/zh";
import { site } from "./help/site";

const ids = Array.from({ length: 3000 }, (_, i) => [...i.toString(16).padStart(32, "0")].map((c) => "abcdefghijklmnop"[parseInt(c, 16)]).join(""));
const day = (n: number) => new Date(Date.UTC(2026, 11, 20) + n * 864e5).toISOString().slice(0, 10);
const rule: RereadSet = { on: true, young: 30, youngEvery: 1, mid: 90, midEvery: 3, every: 14, max: 1_000_000 };

describe("refresh", () => {
  test("tiers by age: 30 days daily, 90 days every 3, the rest and unknown every 14", () => {
    expect(everyDays(0, rule)).toBe(1);
    expect(everyDays(30, rule)).toBe(1);
    expect(everyDays(31, rule)).toBe(3);
    expect(everyDays(90, rule)).toBe(3);
    expect(everyDays(91, rule)).toBe(14);
    expect(everyDays(undefined, rule)).toBe(14);
  });
  test("every id comes up exactly once per cycle of its tier", () => {
    const age = new Map<string, number>();
    ids.slice(0, 100).forEach((i) => age.set(i, 5));
    ids.slice(100, 400).forEach((i) => age.set(i, 60));
    ids.slice(400, 600).forEach((i) => age.set(i, 400));
    const count = new Map<string, number>();
    for (let n = 0; n < 42; n++) for (const i of due(ids, day(n), age, new Set(), rule)) count.set(i, (count.get(i) ?? 0) + 1);
    ids.forEach((i, k) => expect(count.get(i)).toBe(k < 100 ? 42 : k < 400 ? 14 : 3));
  });
  test("youngest first, skips what the scan reads anyway, and the cap cuts the oldest", () => {
    const age = new Map(ids.slice(2900).map((i) => [i, 1]));
    const d = due(ids, day(3), age, new Set(), rule);
    expect(d.slice(0, 100)).toEqual(ids.slice(2900));
    expect(d.length).toBeGreaterThan(100 + 150);
    expect(d.length).toBeLessThan(100 + 270);
    expect(due(ids, day(3), age, new Set(d.slice(0, 10)), rule).length).toBe(d.length - 10);
    // the cap takes only the youngest, and others of them the next day
    const [a, b] = [3, 4].map((n) => due(ids, day(n), age, new Set(), { ...rule, max: 5 }));
    expect([a.length, b.length, [...a, ...b].every((i) => age.has(i))]).toEqual([5, 5, true]);
    expect(a).not.toEqual(b);
    expect(slot(ids[1], 14)).toBe(slot(ids[1], 14));
  });
});

const first = REFRESH.first;
test("turned off, nothing is read again", () => expect(due(ids, day(3), new Map(), new Set(), { ...rule, on: false })).toEqual([]));

test("the pages a day of each tier", () => {
  const now = 1_800_000_000, ago = (d: number) => now - d * 86400;
  const ages = agesOf([...Array(60).fill(ago(5)), ...Array(30).fill(ago(30)), ...Array(30).fill(ago(31)), ...Array(140).fill(ago(400)), null, undefined], now);
  expect(ages.total).toBe(262);
  expect(loadOf(first, ages)).toEqual([90, 10, 10]);
  expect(tooMuch({ ...first, max: 1000 }, { total: 14_000_000, by: [] })).not.toBeNull();
  expect([tooMuch({ ...first, on: false }, { total: 14_000_000, by: [] }), tooMuch(first, null), tooMuch(first, ages)]).toEqual([null, null, null]);
});

test("settings that make no sense are refused, in both languages, and the scan then goes on as at first", () => {
  expect(readRereadSet({ ...first, more: 1 })).toEqual(first);
  for (const bad of [null, { ...first, on: 1 }, { ...first, every: 29 }, { ...first, max: 1.5 }, { ...first, young: 90 }, { ...first, midEvery: 14, every: 7 }]) {
    const said = readRereadSet(bad);
    expect(typeof said).toBe("string");
    expect(zh(said as string)).not.toBeNull();
    expect(setFrom(JSON.stringify(bad))).toEqual(first);
  }
  expect([setFrom(null), setFrom(""), setFrom("{")]).toEqual([first, first, first]);
  expect(setFrom(JSON.stringify({ ...first, every: 7 })).every).toBe(7);
});

test("the texts say what is set, in both languages", () => {
  const set = { ...first, young: 20, youngEvery: 2, every: 10 };
  expect(planSays(set)).toBe("Extensions launched in the last 20 days are read about every 2 days, those of the last 90 days about every 3 days, and older ones about every 10 days.");
  for (const s of [first, set, { ...first, on: false }]) { expect(zh(planSays(s))).toBe(planSays(s, "zh")); expect(zh(lateSays(s))).toBe(lateSays(s, "zh")); }
  expect(withReread("REREAD-PLAN-ZH REREAD-MOST-EN", set)).toBe(`${planSays(set, "zh")} 90,000`);
});

test("an administrator sets it, and the site's texts follow", async () => {
  const ages = { total: 420_000, by: Array(366).fill(30_000) }, MD = "# Data\n\nREREAD-PLAN-EN";
  const ASSETS = { fetch: async (r: Request) => { const p = new URL(r.url).pathname; return p === "/data/index/ages.json" ? Response.json(ages) : p === "/docs/en/data.md" ? new Response(MD) : new Response("<html>shell</html>", { headers: { "Content-Type": "text/html" } }); } } as unknown as Fetcher;
  const s = site({ ASSETS }), ann = s.browser(), boss = s.browser(), AT = "/api/admin/reread";
  await ann.byCode("ann@x.test"); await boss.byCode("boss@x.test");
  const doc = async () => (await ann.ask("/docs/en/data.md")).text(), mine = async () => (await ann.json<Me>("/api/me")).reread;
  expect((await ann.ask(AT)).status).toBeGreaterThanOrEqual(403);
  expect(await boss.json<AdminReread>(AT)).toMatchObject({ set: first, at: null, ages: { total: 420_000 }, last: null });
  expect([await doc(), await mine()]).toEqual([`# Data\n\n${planSays(first)}`, first]);
  const set = { ...first, every: 7 };
  expect((await boss.ask(AT, { body: { ...set, max: 1000 } })).status).toBe(400);
  expect((await boss.ask(AT, { body: { ...set, every: 0 } })).status).toBe(400);
  expect(await boss.json<AdminReread>(AT, { body: set })).toMatchObject({ set, at: expect.any(Number) });
  expect([await doc(), await mine()]).toEqual([`# Data\n\n${planSays(set)}`, set]);
});

test("the age of an extension comes from the whole store's launch dates, not only from what the scan met itself", async () => {
  const id = ids[7], files: Record<string, string> = { "snap/2026-12-24.txt": `${id}\tx`, "snap/2026-12-25.txt": `${id}\tx`, "catalog/items.json": "{}",
    "backfill/items-a.csv": `id,name,users,rating,ratings,category,created,updated,site,publisher,summary,read\n${id},A,1,,,,${new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10)},,,,,2026-12-19\n` };
  const store = { list: async (p: string) => Object.keys(files).filter((k) => k.startsWith(p)), getText: async (k: string) => files[k] ?? null, putText: async () => {} } as unknown as Store;
  const plan = (d: string) => planRefresh({ store, fetchText: async () => "", base: "", day: d, run: "r" });
  expect([await plan("2026-12-24"), await plan("2026-12-25")]).toEqual([{ refresh: 1 }, { refresh: 1 }]);
});
