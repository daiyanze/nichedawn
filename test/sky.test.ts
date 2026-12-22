import { expect, test } from "bun:test";
import { greeting, isNight, skyArt } from "../web/lib/sky";
import { zh } from "../web/shell/zh";

test("the login's sky goes by the visitor's clock, and every greeting has its Chinese", () => {
  expect([5, 6, 17, 18, 0].map(isNight)).toEqual([true, false, false, true, true]);
  expect([8, 14, 20, 3].map((h) => greeting(h).split(",")[0])).toEqual(["Good morning", "Good afternoon", "Good evening", "Good evening"]);
  for (const h of [8, 14, 20]) expect(zh(greeting(h))).not.toMatch(/[a-z]/);
});

test("the picture is the same at every visit, whole, and hidden from screen readers", () => {
  for (const night of [true, false]) {
    const art = skyArt(night);
    expect(art).toBe(skyArt(night));
    expect(art).not.toMatch(/NaN|undefined/);
    expect(art.match(/<svg[^>]*aria-hidden="true"/g)).toHaveLength(3);
    expect(art.match(/<g\b/g)!.length).toBe(art.match(/<\/g>/g)!.length);
  }
});
