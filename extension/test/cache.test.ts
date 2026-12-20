import { expect, test } from "bun:test";
import { DayCache, endOfDay, isFresh, nextRefresh, type Area } from "../src/cache";

function memoryArea(): Area & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return {
    data,
    async get(keys) { return keys === null ? { ...data } : Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])); },
    async set(items) { Object.assign(data, items); },
    async remove(keys) { for (const k of keys) delete data[k]; },
  };
}

test("an answer is kept until the next local midnight", () => {
  const noon = new Date(2026, 11, 20, 12, 0, 0).getTime();
  expect(endOfDay(noon)).toBe(new Date(2026, 11, 21, 0, 0, 0).getTime());
  expect(endOfDay(new Date(2026, 11, 31, 23, 59, 59).getTime())).toBe(new Date(2027, 0, 1).getTime());
  expect(endOfDay(new Date(2026, 11, 21, 0, 0, 0).getTime())).toBe(new Date(2026, 11, 22).getTime());
  expect(isFresh({ value: 1, expires: endOfDay(noon) }, noon)).toBe(true);
  expect(isFresh({ value: 1, expires: endOfDay(noon) }, endOfDay(noon))).toBe(false);
  expect(isFresh(undefined, noon)).toBe(false);
});

test("the cache answers the same day, forgets the next day and prunes old entries", async () => {
  let now = new Date(2026, 11, 20, 9, 0).getTime();
  const area = memoryArea(), cache = new DayCache(area, () => now);
  await cache.set("t:claude export", { early: 40 });
  now = new Date(2026, 11, 20, 23, 59).getTime();
  expect(await cache.get<{ early: number }>("t:claude export")).toEqual({ early: 40 });
  now = new Date(2026, 11, 21, 0, 0, 1).getTime();
  expect(await cache.get("t:claude export")).toBeUndefined();
  expect(area.data).toEqual({}); // removed when found stale

  await cache.set("a", 1);
  area.data["other"] = "not ours";
  now += 864e5;
  await cache.set("b", 2);
  expect(await cache.prune()).toBe(1);
  expect(Object.keys(area.data).sort()).toEqual(["c:b", "other"]);
});

test("the badge refresh runs at the next 23:30 UTC", () => {
  const at = { hour: 23, minute: 30 };
  expect(new Date(nextRefresh(Date.UTC(2026, 11, 20, 12), at)).toISOString()).toBe("2026-12-20T23:30:00.000Z");
  expect(new Date(nextRefresh(Date.UTC(2026, 11, 20, 23, 30), at)).toISOString()).toBe("2026-12-21T23:30:00.000Z");
});
