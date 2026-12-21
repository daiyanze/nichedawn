import { expect, test } from "bun:test";
import { platformsOf, today, TODAY } from "../src/today";
import type { CatalogItem, Gap } from "../src/types";

const DAY = "2026-12-21", NOW = Date.parse(DAY + "T00:00:00Z") / 1000, D = 86400;
const item = (id: string, name: string, users: number, ageDays: number, more: Partial<CatalogItem> = {}): CatalogItem => ({
  id: id.padEnd(32, "a"), name, users, rating: null, nr: null, cat: null, created: NOW - ageDays * D, updated: NOW - ageDays * D, site: null,
  pub: { id: "p-" + id, name: null }, seen: DAY, read: DAY, ...more,
});

test("a platform is named by whole words of the extension's name", () => {
  expect(platformsOf("Notifier for WhatsApp Web")).toEqual(["whatsapp"]);
  expect(platformsOf("X (Twitter) Mass Unfollow")).toEqual(["twitter"]);
  expect(platformsOf("Meeting notes for Google Meet and Gmail")).toEqual(["gmail", "meet"]);
  expect(platformsOf("YouTubers toolkit")).toEqual([]);
});

test("rates, rising and open needs come from the whole store", () => {
  const youtube = Array.from({ length: TODAY.minLaunches }, (_, i) => item(`y${i}`, `Tool ${i} for YouTube`, i < 2 ? 5000 : 10, 30));
  const listed = [
    ...youtube,
    item("old", "YouTube Downloader", 200_000, 2000, { updated: NOW - 800 * D }),
    item("huge", "YouTube", 50_000_000, 4000, { rating: 2, nr: 9000 }),
    item("low", "Ad skip for YouTube", 40_000, 500, { updated: NOW - 3 * D, rating: 2.9, nr: 300 }),
  ];
  const gone: Gap[] = [{ kind: "delisted", term: "", id: "g".repeat(32), name: "Gone for YouTube", users: 3000, days: null }];
  const t = today(DAY, listed, gone, new Map([["y0".padEnd(32, "a"), 4000]]), new Map([["y0".padEnd(32, "a"), 5000]]));
  const yt = t.platforms.find((p) => p.key === "youtube")!;
  expect([yt.n90, yt.hit]).toEqual([TODAY.minLaunches, 2]);
  expect(t.platforms.some((p) => p.key === "gmail")).toBe(false); // too few launches to give a rate
  expect(t.rising.map((x) => x.users)).toEqual([5000, 5000]);
  // the delisted one first, then the biggest; a household name with millions of users is not an opening
  expect(t.open.map((x) => [x.why, x.users])).toEqual([["gone", 3000], ["stale", 200_000], ["low", 40_000]]);
  expect(t.up.map((m) => [m.from, m.to])).toEqual([[4000, 5000]]);
  expect(t.compared).toBe(1);
});
