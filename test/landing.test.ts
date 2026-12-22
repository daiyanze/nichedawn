import { expect, test } from "bun:test";
import { LANDING_ROWS, LANDING_SPARKS, landingHtml } from "../src/landing";
import type { Today } from "../src/today";
import { zh } from "../web/shell/zh";

const tpl = await Bun.file("web/landing/index.html").text();
const item = (i: number) => ({ id: "a".repeat(31) + i, name: `Ext <${i}>`, users: 2000 * (i + 1), age: i + 1, upd: 1, rating: 4.5, ratings: 10, pubN: i ? 3 : 1, site: null, hosts: [] });
const t: Today = { day: "2026-12-21", n90: 74890, hit: 382, platforms: [{ key: "ebay", label: "eBay", n: 400, n90: 100, hit: 4, open: 1 }, { key: "x", label: "X", n: 9, n90: 200, hit: 2, open: 0 }], rising: Array.from({ length: 9 }, (_, i) => item(i)), open: [], compared: 0, up: [], down: [] };

test("the latest scan's numbers and extensions are written into the page", () => {
  const html = landingHtml(tpl, t, { "2026-12-20": { new: 509 }, "2026-12-21": { ids: 416750, new: 1018, gone: 143, top: "a <b>", checked: 424 } });
  // the hero's picture: the five biggest risers float over the sun, each a link to its page
  expect(html.match(/<a href="\/app\/item\?id=a+\d" style="--i:\d;--d:[\d.]+s">/g)?.length).toBe(LANDING_SPARKS);
  expect(html).toContain('<tspan class="nm" translate="no">Ext &lt;0&gt;</tspan><tspan class="us" x="208" dy="13">2,000 users</tspan>');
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
    expect(html).not.toContain("<table");
    expect(html).not.toContain("lpstats");
    expect(html).not.toContain("lpart");
    expect(html).toContain("bn-rise");
    expect(html).not.toMatch(/\{\{|proof-->/);
    expect(html).toContain('class="footgrid"');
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

test("the ways to use it: the top keyword's brief is the example, and without one the words stand alone", () => {
  const brief = { term: "a <b>", verdict: "WATCH", score: 34, reasons: "first entrant 10 days ago", host: null, category: null, matched: 1, entrants: 1, wave_days: 10, days_left: 4,
    rivals: [{ id: "r".repeat(32), name: "Rival <1>", users: 64, age: 10, rating: 5, ratings: 1, updated_days: 10, site: null, publisher: null, publisher_id: null }], weak: [], hints: [] };
  const html = landingHtml(tpl, t, { "2026-12-21": { ids: 1, top: "a <b>" } }, brief as never);
  expect(html).toContain('<a href="/app/term?t=a%20%3Cb%3E" translate="no">a &lt;b&gt;</a><span class="chipst" style="--dot:var(--watch)"><i></i>Watch</span>');
  expect(html).toContain("<dt>Days left</dt><dd>4</dd>");
  expect(html).toContain('translate="no">Rival &lt;1&gt;</a><b>64</b>');
  expect(html).toContain("chromewebstore.google.com/search/a &lt;b&gt;");
  expect(html.match(/<li translate="no">Use nichedawn/g)?.length).toBe(2);
  const bare = landingHtml(tpl, t, { "2026-12-21": { ids: 1 } });
  expect(bare).not.toMatch(/lpterm|\{\{/);
  // the side panel is the extension's own page in a frame: the search for the top keyword, or its other screen
  expect(html).toContain('<iframe class="lppanel" src="/panel/sidepanel.html?url=https%3A%2F%2Fchromewebstore.google.com%2Fsearch%2Fa%20%3Cb%3E"');
  expect(bare).toContain('src="/panel/sidepanel.html?url=https%3A%2F%2Fchromewebstore.google.com"');
  expect(bare).toContain("A call on every new keyword");
  // every line of the part is in the Chinese table
  for (const s of ["Use it the way you work", "Ask your agent", "Chrome side panel: the call beside your store search", "Not in the store yet, for now you load it from the source", "Search and keyboard"]) expect(zh(s)).not.toBeNull();
});
