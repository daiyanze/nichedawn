import { expect, test } from "bun:test";
import { ago, compact, SITE_WORDS } from "../src/i18n";
import { siteOfTab, slide, slidesOn } from "../src/slide";

test("the panel slides in on websites, not on Chrome's own pages or its store", () => {
  expect(["https://github.com/a", "http://localhost:3000/", "https://google.com/webstore"].map(slidesOn)).toEqual([true, true, true]);
  expect([undefined, "chrome://newtab/", "file:///a.html", "https://chromewebstore.google.com/search/x", "https://chrome.google.com/webstore/detail/x"].map(slidesOn)).toEqual(Array(5).fill(false));
  // the name alone leaves the browser
  expect(siteOfTab("https://www.youtube.com/watch?v=secret#t")).toBe("youtube.com");
});

test("what is sent into the page needs nothing from outside itself", () => {
  const src = new Bun.Transpiler({ loader: "ts" }).scanImports(`(${slide.toString()})`);
  expect(src).toEqual([]);
  expect(slide.toString()).not.toMatch(/\b(chrome|slidesOn|siteOfTab)\b/);
});

test("ages and numbers are short, and both languages say the same things", () => {
  expect([ago(365, "en"), ago(31, "en"), ago(730, "zh"), ago(700, "zh")]).toEqual(["12 months", "1 month", "2 年", "23 个月"]);
  expect([compact(1_234_567, "en"), compact(340_000, "en"), compact(340_000, "zh"), compact(8, "zh")]).toEqual(["1.2M", "340K", "34万", "8"]);
  const text = JSON.stringify(Object.values(SITE_WORDS).map((w) => Object.values(w).map((v) => (typeof v === "function" ? (v as (...a: unknown[]) => string)("1", "2") : v))));
  expect(text).not.toMatch(/[·→]/);
});
