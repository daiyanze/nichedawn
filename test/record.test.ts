// Days left, follow-up readings, the track record and the payoff table: all from made-up history.
import { describe, expect, test } from "bun:test";
import { stat } from "../src/check";
import { daysLeft, flags, followUps, payoff, record } from "../src/record";
import type { Item, TermIndex } from "../src/types";

const idx: TermIndex = {
  "alpha tool": { "2026-12-01": [1, 300, 300, 0, "G", 80], "2026-12-08": [3, 2500, 2000, 0, "S", 0], "2026-12-31": [5, 15000, 12000, 1, "S", 0] },
  "beta tool": { "2026-12-01": [1, 0, 0, 0, "S", 0], "2026-12-03": [2, 60, 50, 0, "W", 40] },
  "never flagged": { "2026-12-01": [0, 0, 0, 0, "S", 0] },
};

describe("days left", () => {
  test("age closes the window when the leader is slow", () => {
    expect(daysLeft(3, 30, 10)).toEqual({ days: 11, by: "age" });
    expect(daysLeft(20, 30, 1)).toEqual({ days: 0, by: "age" });
  });
  test("a fast leader closes it sooner, but never before the fresh days are over", () => {
    expect(daysLeft(5, 400, 200)).toEqual({ days: 3, by: "leader" });
    expect(daysLeft(1, 900, 900)).toEqual({ days: 3, by: "leader" });
    expect(daysLeft(6, 1500, 250)).toEqual({ days: 0, by: "leader" });
  });
});

describe("track record", () => {
  test("a term is flagged on its first GO or WATCH day", () => {
    expect(flags(idx)).toEqual([{ term: "alpha tool", day: "2026-12-01", verdict: "GO", users: 300 }, { term: "beta tool", day: "2026-12-03", verdict: "WATCH", users: 50 }]);
  });
  test("terms without a reading at a checkpoint are checked again", () => {
    expect(followUps(idx, "2026-12-09")).toEqual([]); // alpha has its 7-day reading, beta is 6 days old
    expect(followUps(idx, "2026-12-10")).toEqual(["beta tool"]);
    expect(followUps(idx, "2027-01-02")).toEqual(["beta tool"]); // alpha's reading of 12-31 is its 30-day one
    expect(followUps(idx, "2027-03-01")).toEqual(["alpha tool", "beta tool"]);
    expect(followUps(idx, "2027-03-01", 1)).toEqual(["alpha tool"]);
    expect(followUps(idx, "2027-06-01")).toEqual([]); // past the last checkpoint and its grace
  });
  test("hits and misses are both counted", () => {
    const r = record(idx, "2027-01-05")!;
    expect(r).toMatchObject({ from: "2026-12-01", to: "2027-01-05", flagged: 2 });
    expect(r.rows.map((o) => [o.term, o.at, o.now, o.taken])).toEqual([["beta tool", {}, 50, false], ["alpha tool", { 7: 2000, 30: 12000 }, 12000, true]]);
    expect(r.checkpoints.GO).toEqual([{ days: 7, due: 1, measured: 1, k1: 1, k10: 0, median: 2000 }, { days: 30, due: 1, measured: 1, k1: 1, k10: 1, median: 12000 }, { days: 90, due: 0, measured: 0, k1: 0, k10: 0, median: 0 }]);
    expect(r.checkpoints.WATCH[0]).toEqual({ days: 7, due: 1, measured: 0, k1: 0, k10: 0, median: 0 });
    expect(record({ x: { "2026-12-01": [0, 0, 0, 0, "S", 0] } }, "2026-12-02")).toBeNull();
  });
});

describe("payoff by launch day", () => {
  const NOW = 1_800_000_000, DAY = 86400;
  const item = (c: string, name: string, users: number, age: number): Item => ({ id: c.repeat(32), name, users, created: NOW - age * DAY, site: null, cat: null, rating: null, nr: null });
  test("entrants are grouped by days after the first one", () => {
    const wave = stat("sound sticker", [item("a", "Sound Sticker", 6000, 20), item("b", "Sound Sticker Pro", 3000, 19), item("c", "Sound Sticker Maker", 100, 12), item("d", "Sound Sticker New", 5, 2)], NOW);
    const single = stat("lonely", [item("e", "Lonely", 900, 30)], NOW);
    const p = payoff([wave, single], "2026-12-19");
    expect(p.waves).toBe(1);
    expect(p.bands.map((b) => [b.from, b.to, b.n, b.median_users, b.k1])).toEqual([[0, 1, 2, 6000, 2], [2, 4, 0, 0, 0], [5, 14, 1, 100, 0], [15, null, 0, 0, 0]]);
    expect(p.bands[0].median_pace).toBe(300);
  });
});
