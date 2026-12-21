import { expect, test } from "bun:test";
import { daysBetween, typedDay } from "../web/lib/days";

test("a typed day is made whole for the start or the end of a range", () => {
  expect(typedDay("2026-12-05", false)).toBe("2026-12-05");
  expect(typedDay("2026/12/5", true)).toBe("2026-12-05");
  expect(typedDay("2026.2", false)).toBe("2026-02-01");
  expect(typedDay("2026-02", true)).toBe("2026-02-28");
  expect(typedDay("2024", true)).toBe("2024-12-31");
  expect(typedDay(" 2024 ", false)).toBe("2024-01-01");
  expect(typedDay("2026-13", false)).toBeNull();
  expect(typedDay("2026-02-30", false)).toBeNull();
  expect(typedDay("yesterday", false)).toBeNull();
});

test("every day of a free picker", () => {
  expect(daysBetween("2026-02-27", "2026-03-02")).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  expect(daysBetween("2026-03-02", "2026-03-01")).toEqual([]);
});
