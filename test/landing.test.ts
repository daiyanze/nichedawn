import { expect, test } from "bun:test";
import { LANDING_ROWS, landingHtml } from "../src/landing";
import type { Today } from "../src/today";
import { zh } from "../web/shell/zh";

const tpl = await Bun.file("web/landing/index.html").text();
const item = (i: number) => ({ id: "a".repeat(31) + i, name: `Ext <${i}>`, users: 2000 * (i + 1), age: i + 1, upd: 1, rating: 4.5, ratings: 10, pubN: i ? 3 : 1, site: null, hosts: [] });
const t: Today = { day: "2026-12-21", n90: 74890, hit: 382, platforms: [], rising: Array.from({ length: 9 }, (_, i) => item(i)), open: [], compared: 0, up: [], down: [] };

test("the latest scan's numbers and extensions are written into the page", () => {
  const html = landingHtml(tpl, t, { ids: 416750, new: 1018, gone: 143 });
  expect(html).toContain("<b data-count>416,750</b>");
  expect(html).toContain("<b>74,890</b> extensions launched in the last 90 days. <b>382</b> reached 1,000 users");
  expect(html).toContain("See all 9 on today's page");
  expect(html.match(/<tr><td>/g)?.length).toBe(LANDING_ROWS);
  expect(html).toContain("Ext &lt;0&gt;");
  expect(html).toContain("1 day ago");
  expect(html).not.toMatch(/\{\{|proof-->/);
});

test("with no scan, the part that shows extensions is left out and nothing is left unfilled", () => {
  for (const none of [null, { ...t, rising: [] }]) {
    const html = landingHtml(tpl, none);
    expect(html).not.toContain("lpshot");
    expect(html).not.toContain("lpread");
    expect(html).not.toMatch(/\{\{|proof-->/);
    expect(html).toContain('class="footgrid"');
  }
});

test("the page's links lead into the app, never back to itself for Today", () => {
  expect(tpl).toContain('href="/today"');
  expect(tpl).not.toMatch(/<li><a href="\/">/);
});

test("the landing page's lines with numbers have Chinese wording", () => {
  expect(zh("<b>74,890</b> extensions launched in the last 90 days. <b>382</b> reached 1,000 users")).toBe("最近 90 天上架了 <b>74,890</b> 个插件，其中 <b>382</b> 个达到 1,000 用户");
  expect(zh("See all 71 on today's page")).toBe("在“今天”页看全部 71 个");
  expect(zh("40 days ago")).not.toBeNull();
});
