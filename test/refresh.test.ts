// The rolling re-read's schedule; no network.
import { describe, expect, test } from "bun:test";
import { due, everyDays, slot } from "../src/refresh";

const ids = Array.from({ length: 3000 }, (_, i) => [...i.toString(16).padStart(32, "0")].map((c) => "abcdefghijklmnop"[parseInt(c, 16)]).join(""));
const day = (n: number) => new Date(Date.UTC(2026, 11, 20) + n * 864e5).toISOString().slice(0, 10);
const rule = { tiers: [[30, 1], [90, 3]] as [number, number][], cycleDays: 14, max: 1_000_000 };

describe("refresh", () => {
  test("tiers by age: 30 days daily, 90 days every 3, the rest and unknown every 14", () => {
    expect(everyDays(0, rule)).toBe(1);
    expect(everyDays(30, rule)).toBe(1);
    expect(everyDays(31, rule)).toBe(3);
    expect(everyDays(90, rule)).toBe(3);
    expect(everyDays(91, rule)).toBe(14);
    expect(everyDays(undefined, rule)).toBe(14);
  });
  test("every id comes up exactly once per cycle of its tier", () => {
    const age = new Map<string, number>();
    ids.slice(0, 100).forEach((i) => age.set(i, 5));
    ids.slice(100, 400).forEach((i) => age.set(i, 60));
    ids.slice(400, 600).forEach((i) => age.set(i, 400));
    const count = new Map<string, number>();
    for (let n = 0; n < 42; n++) for (const i of due(ids, day(n), age, new Set(), rule)) count.set(i, (count.get(i) ?? 0) + 1);
    ids.forEach((i, k) => expect(count.get(i)).toBe(k < 100 ? 42 : k < 400 ? 14 : 3));
  });
  test("youngest first, skips what the scan reads anyway, and the cap cuts the oldest", () => {
    const age = new Map(ids.slice(2900).map((i) => [i, 1]));
    const d = due(ids, day(3), age, new Set(), rule);
    expect(d.slice(0, 100)).toEqual(ids.slice(2900));
    expect(d.length).toBeGreaterThan(100 + 150);
    expect(d.length).toBeLessThan(100 + 270);
    expect(due(ids, day(3), age, new Set(d.slice(0, 10)), rule).length).toBe(d.length - 10);
    expect(due(ids, day(3), age, new Set(), { ...rule, max: 5 })).toEqual(ids.slice(2900, 2905));
    expect(slot(ids[1], 14)).toBe(slot(ids[1], 14));
  });
});
