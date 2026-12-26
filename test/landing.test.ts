import { expect, test } from "bun:test";
import { LANDING_ROWS, LANDING_SPARKS, landingHtml } from "../src/landing";
import type { Today } from "../src/today";
import { judge } from "../src/judge";
import { sampleSite, samples, statOf } from "../src/sample";
import { zh } from "../web/shell/zh";

const tpl = await Bun.file("web/landing/index.html").text();
const item = (i: number) => ({ id: "a".repeat(31) + i, name: `Ext <${i}>`, users: 2000 * (i + 1), age: i + 1, upd: 1, rating: 4.5, ratings: 10, pubN: i ? 3 : 1, site: null, hosts: [] });
const t: Today = { day: "2026-12-21", n90: 74890, hit: 382, platforms: [{ key: "ebay", label: "eBay", n: 400, n90: 100, hit: 4, open: 1 }, { key: "x", label: "X", n: 9, n90: 200, hit: 2, open: 0 }], rising: Array.from({ length: 9 }, (_, i) => item(i)), open: [], compared: 0, up: [], down: [] };

test("the latest scan's numbers and extensions are written into the page", () => {
  const html = landingHtml(tpl, t, { "2026-12-20": { new: 509 }, "2026-12-21": { ids: 416750, new: 1018, gone: 143, top: "a <b>", checked: 424 } });
  // the hero's picture: the five biggest risers float over the sun, each a link to its page
  expect(html.match(/<a href="\/app\/item\?id=a+\d" style="--i:\d;--d:[\d.]+s">/g)?.length).toBe(LANDING_SPARKS);
  expect(html).toContain('<tspan class="nm" translate="no">Ext &lt;0&gt;</tspan><tspan class="us" x="474" dy="16">2,000 users</tspan>');
  expect(html).toContain('<a href="/app/day/2026-12-21">Scan of 2026-12-21</a>');
  expect(html).toContain("<b data-count>416,750</b>");
  expect(html).toContain("<b data-count>382</b><span>of 74,890 launches in 90 days reached 1,000 users</span>");
  expect(html).toContain("See all 9 on today's page");
  expect(html.match(/<tr><td>/g)?.length).toBe(LANDING_ROWS);
  expect(html).toContain("Ext &lt;0&gt;");
  expect(html).toContain("1 day ago");
  expect(html).toContain('<li><span translate="no">eBay</span><b>4 of 100</b></li>');
  expect(html).not.toMatch(/\{\{|proof-->/);
});

test("with no scan, the part that shows extensions is left out and nothing is left unfilled", () => {
  for (const none of [null, { ...t, rising: [] }]) {
    const html = landingHtml(tpl, none);
    expect(html).not.toContain('<table class="rows"');
    expect(html).not.toContain("lpstats");
    expect(html).not.toContain("lpdawn");
    expect(html).toContain("bn-rise");
    expect(html).not.toMatch(/\{\{|proof-->/);
    expect(html).toContain('class="footgrid"');
    expect(html).toContain('<svg class="footart"');
  }
});

test("the page's links lead into the app, never back to itself for Today", () => {
  expect(tpl).toContain('href="/app"');
  expect(tpl).not.toMatch(/<li><a href="\/">/);
});

test("the landing page's lines with numbers have Chinese wording", () => {
  expect(zh("of 74,890 launches in 90 days reached 1,000 users")).toBe("90 天内上架的 74,890 个里，达到 1,000 用户的");
  expect(zh("See all 71 on today's page")).toBe("在“今天”页看全部 71 个");
  expect(zh("40 days ago")).not.toBeNull();
});

test("the ways to use it: the extension's panel is its own page, on a made-up website", () => {
  const html = landingHtml(tpl, t, { "2026-12-21": { ids: 1, top: "a <b>" } });
  expect(html).toContain('<iframe class="lppanel" src="/panel/sitepanel.html?sample&amp;site=lumen.example"');
  // every part of the panel has something to show
  const p = sampleSite();
  expect([p.asked, p.facts?.n, p.top.length, p.news.fresh.length > 0, p.news.rising.length > 0]).toEqual(["lumen.example", 8, 5, true, true]);
  expect([p.chances.some((c) => c.gone), p.chances.some((c) => c.stale), p.chances.some((c) => c.rating)]).toEqual([true, true, true]);
  expect(html).not.toMatch(/\{\{/);
  for (const s of ["Use it the way you work", "Ask your agent", "Chrome extension: what is made for the website you are on", "Not in the store yet, for now you load it from the source", "Search and keyboard"]) expect(zh(s)).not.toBeNull();
});

test("the examples to try: made-up keywords judged by the scan's own rules, one of each call, and said to be samples", () => {
  const all = samples();
  // the rules, not this file, decide what each example is called
  for (const x of all) expect(x.v).toEqual(judge({ ...statOf(x) }));
  expect(new Set(all.map((x) => x.v.verdict))).toEqual(new Set(["GO", "WATCH", "SKIP"]));
  expect(new Set(all.map((x) => x.v.status)).size).toBeGreaterThanOrEqual(5);
  const html = landingHtml(tpl, null);
  expect(html.match(/Sample data, made up to show how it works/g)?.length).toBe(3);
  // check an idea: four keywords to pick, the first one's reading shown
  expect(html.match(/<div class="lpdemo lpreading" data-panel="\d"( hidden)?>/g)).toEqual(['<div class="lpdemo lpreading" data-panel="0">', ...[1, 2, 3].map((i) => `<div class="lpdemo lpreading" data-panel="${i}" hidden>`)]);
  expect(html).toContain('<b translate="no">lumen chat export</b><span class="chipst" style="--dot:var(--go)"><i></i>Build now</span>');
  // the table: a body a keyword, with what it is filtered and sorted by
  expect(html.match(/<tbody data-call="(GO|WATCH|SKIP)"/g)?.length).toBe(all.length);
  expect(html).toContain('data-term="pdf to markdown" data-order="2"');
  expect(html.match(/<svg class="tchart"/g)?.length).toBe(all.length);
  // the agent: three questions, each with an answer in both languages
  expect(html.match(/<div class="lpans" data-panel="\d"/g)?.length).toBe(3);
  expect(html).toContain("Build a Chrome extension for the search term &quot;lumen chat export&quot;.");
  expect(html).not.toContain("/app/item?id=sample");
  for (const s of ["Try it: check an idea", "Sample data, made up to show how it works", "Click a row for its trend", "Check your own keyword"]) expect(zh(s)).not.toBeNull();
});
