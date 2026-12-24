// The yearly report: the counts on a small store, what the text of the published one claims, and its pages. No network.
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { blogFiles } from "../src/blog";
import { weeklyFiles } from "../src/report";
import worker, { type Env } from "../src/index";
import { ORIGIN } from "../src/summary";
import type { Item } from "../src/types";
import { countYear, type Year } from "../src/year";
import { facts, shownYears, yearFile, yearListed, yearFiles, yearPath, yearUrls } from "../src/yearpage";

const tpl = await Bun.file("web/blog/index.html").text(), landing = await Bun.file("web/landing/index.html").text();
const at = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000;
let k = 0;
const item = (name: string, created: string, o: { users?: number | null; updated?: string; pub?: string; cat?: string | null } = {}): Item =>
  ({ id: `id${k++}`, name, users: o.users === undefined ? 5 : o.users, rating: null, nr: null, cat: o.cat === undefined ? "productivity/tools" : o.cat, created: at(created), updated: at(o.updated ?? created), site: null, pub: { id: o.pub ?? `p${k}`, name: null } });

describe("the counts", () => {
  const items = [
    item("AI Notes", "2026-01-05", { pub: "a", users: 2000 }), item("Web Table", "2026-01-06", { pub: "a" }), item("Web Tables", "2026-01-07", { pub: "a", users: null }),
    item("Chat GPT Folders", "2026-12-20", { pub: "b", users: 10_000 }), item("Maid Finder", "2026-12-21", { pub: "c" }),
    item("Claude Helper", "2025-12-31", { pub: "b" }), item("Old Big", "2020-01-01", { users: 20_000, updated: "2025-12-31" }), item("Older Big", "2020-01-01", { users: 30_000, updated: "2024-02-01" }), item("Kept Big", "2020-01-01", { users: 1_000_000, updated: "2026-01-01" }),
    item("A theme", "2026-02-01", { cat: "nature" }), item("No category", "2015-02-01", { cat: null }),
  ];
  const y = countYear(2026, "2026-12-24", items, new Map(items.map((x) => [x.id, x.name === "Maid Finder" ? "works with gemini" : "aims to help"])));
  test("extensions of the year, without themes and items that have no category", () => {
    expect(y).toMatchObject({ listed: 9, bare: 1, launched: 5, before: 1, last: "2026-12-21", publishers: 3, single: 2, fresh: 2 });
    expect(y.months).toHaveLength(24);
    expect(y.months[12]).toEqual({ month: "2026-01", launches: 3, publishers: 1, many: 3, known: 3, ai: 1, told: 3 });
    expect(y.months[23]).toMatchObject({ launches: 2, many: 0, ai: 2 });
  });
  test("products and subjects by whole words, users and updates by size", () => {
    expect(y.products.find((p) => p.word === "ChatGPT")).toEqual({ word: "ChatGPT", before: 0, now: 1 });
    expect(y.products.find((p) => p.word === "Claude")).toEqual({ word: "Claude", before: 1, now: 0 });
    expect(y.subjects[0]).toEqual({ word: "web table", before: 0, now: 2 });
    expect(y.quarters[0]).toEqual({ q: 1, n: 3, median: 5, k: [1, 1, 0] });
    expect(y.reached).toEqual([2, 1, 0, 0]);
    expect(y.stale[1]).toEqual({ from: 10_000, n: 2, one: 2, two: 1 });
    expect(y.stale[3]).toEqual({ from: 1_000_000, n: 1, one: 0, two: 0 });
    expect(y.staleUsers).toBe(50_000);
  });
});

const y = JSON.parse(await Bun.file("docs/report/2026.json").text()) as Year, f = facts(y);
test("what the 2026 report says in words is what its figures say", () => {
  const months = f.mine.map((m) => m.launches), ai = f.mine.map(f.aiShare), many = f.mine.map((m) => m.many / m.known), words = y.grew.map((w) => w.word);
  expect(y.launched / y.listed).toBeGreaterThan(0.5);
  // about a fifth of January gone would still leave November at more than twice January
  expect(months[10] / (months[0] / 0.8)).toBeGreaterThan(2);
  expect(months[8]).toBeLessThan(months[7]);
  expect(months[9]).toBeGreaterThan(Math.max(...months.slice(0, 9), ...f.past.map((m) => m.launches)));
  expect(many[8]).toBeLessThan(many[6] / 3);
  expect(Math.max(...ai.slice(8))).toBeLessThan(Math.min(...ai.slice(0, 6)));
  expect(f.at(11).ai).toBeGreaterThan(f.at(1).ai);
  expect(y.products[0]).toMatchObject({ word: "ChatGPT", now: Math.max(...y.products.map((p) => p.now)) });
  for (const w of ["excel", "csv", "capture", "autofill", "subtitles", "local"]) expect(words).toContain(w);
  expect(y.faded.filter((w) => w.now > w.before).length).toBeGreaterThan(y.faded.length / 2);
  expect(f.popular.one / f.popular.n).toBeGreaterThan(1 / 3);
  expect(y.reached[3]).toBeGreaterThan(1);
});

test("the pages: whole, in both languages, with a picture of their own and links that lead somewhere", async () => {
  const files = yearFiles(tpl, landing, [y]);
  expect(Object.keys(files)).toEqual(["en/2026.txt", "zh/2026.txt"]);
  const env = { ASSETS: { fetch: async (r: Request) => { const t = files[new URL(r.url).pathname.replace("/report/", "")]; return t ? new Response(t) : new Response("<app>", { headers: { "Content-Type": "text/html" } }); } } } as unknown as Env;
  const get = (p: string) => worker.fetch(new Request(`https://x.test${p}`), env, { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext);
  for (const { path } of yearUrls([y])) {
    const r = await get(path), text = await r.text(), main = text.match(/<main[\s\S]*<\/main>/)![0];
    expect([path, r.status, r.headers.get("Content-Type")]).toEqual([path, 200, "text/html; charset=utf-8"]);
    expect(text).toContain(`<link rel="canonical" href="https://x.test${path}">`);
    expect(text).not.toContain(ORIGIN);
    expect(main).not.toMatch(/\{\{|undefined|NaN|Infinity|·|→/);
    const image = text.match(/og:image" content="https:\/\/x\.test\/icons\/([^"]+)"/)![1];
    expect(existsSync(`web/icons/${image}`), image).toBe(true);
    for (const [, id] of main.matchAll(/href="#([^"]+)"/g)) expect(main).toContain(`id="${id}"`);
  }
  for (const p of ["/report/2025", "/report/x", "/report/en/2026"]) expect((await get(p)).status, p).toBe(404);
  expect((await get("/report/2026/")).headers.get("Location")).toBe("https://x.test/report/2026");
  expect([yearFile("/report/zh/2026"), yearPath("zh", 2026)]).toEqual(["/report/zh/2026.txt", "/report/zh/2026"]);
});

test("a report that is not open is on the staging site only, and the bar and the footer never name one", () => {
  expect(shownYears([y], true, [])).toEqual([y]);
  expect(shownYears([y], false, [])).toEqual([]);
  expect(shownYears([y], false, [2026])).toEqual([y]);
  expect(landing).not.toContain("/report/");
});

test("the list of reports has a shown one first, with the weeks after it", () => {
  const week = { from: "2026-12-14", to: "2026-12-20", scans: 7, listed: 9, new: 3, gone: 1, checked: 2, go: 0, watch: 0, top: [] };
  const list = weeklyFiles(tpl, landing, [week], () => false, yearListed([y]))["en/index.txt"];
  expect(list.indexOf('href="/report/2026"')).toBeGreaterThan(0);
  expect(list.indexOf('href="/report/2026"')).toBeLessThan(list.indexOf('href="/report/2026-12-20"'));
  expect(list).toContain('<a href="/report" aria-current="page">');
  expect(weeklyFiles(tpl, landing, [week], () => false, yearListed([]))["en/index.txt"]).not.toContain('/report/2026"');
});

test("the blog lists a report that is shown, in both languages and in the feed", () => {
  const none = { en: [], zh: [] }, out = blogFiles(tpl, landing, none, yearListed([y]));
  expect(out["en/index.txt"]).toContain('<h2><a href="/report/2026">The 2026 Chrome extension report</a></h2>');
  expect(out["zh/index.txt"]).toContain('<h2><a href="/report/zh/2026">2026 Chrome 插件年度报告</a></h2>');
  expect(out["en/feed.txt"]).toContain(`<link href="${ORIGIN}/report/2026"/>`);
  expect(blogFiles(tpl, landing, none, yearListed([]))["en/index.txt"]).not.toContain("/report/");
});
