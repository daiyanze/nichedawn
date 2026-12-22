import { expect, test } from "bun:test";
import { greeting, skyArt } from "../web/lib/sky";
import { zh } from "../web/shell/zh";

test("the login's greeting goes by the visitor's clock, and every one has its Chinese", () => {
  expect([6, 14, 18, 5].map((h) => greeting(h).split(",")[0])).toEqual(["Good morning", "Good afternoon", "Good evening", "Good evening"]);
  for (const h of [8, 14, 20]) expect(zh(greeting(h))).not.toMatch(/[a-z]/);
});

test("day and night are both drawn, the same at every visit, whole, and hidden from screen readers", () => {
  const art = skyArt();
  expect(art).toBe(skyArt());
  expect(art).not.toMatch(/NaN|undefined/);
  for (const half of ["lgday", "lgnight"]) expect(art).toContain(`<div class="${half}">`);
  expect(art.match(/<svg[^>]*aria-hidden="true"/g)).toHaveLength(6);
  expect(art.match(/<g\b/g)!.length).toBe(art.match(/<\/g>/g)!.length);
});
