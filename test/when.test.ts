import { expect, test } from "bun:test";
import { spell } from "../web/lib/when";

test("a bar says when it began, and its end when it stands for more than an hour", () => {
  const H = 3600_000, now = Date.parse("2026-12-22T11:20:00Z"), hour = Date.parse("2026-12-22T11:00:00Z"); // 20:20 in Tokyo
  expect(spell(hour, H, now)).toBe("20:00");
  expect(spell(hour - 12 * H, 6 * H, now)).toBe("08:00 – 14:00");
  expect(spell(hour - 24 * H, 6 * H, now)).toBe("12-21 20:00 – 02:00");
  expect(spell(hour - 3 * H, 6 * H, now)).toBe("17:00 – 20:20"); // the last bar ends now
});
