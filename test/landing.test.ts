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
