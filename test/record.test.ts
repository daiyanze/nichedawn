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
  test("counted from the first launch to day 45", () => {
    expect([0, 3, 45, 60].map(daysLeft)).toEqual([45, 42, 0, 0]);
  });
});

describe("track record", () => {
  test("a term is flagged on its first GO or WATCH day", () => {
    expect(flags(idx)).toEqual([{ term: "alpha tool", day: "2026-12-01", verdict: "GO", users: 300, rule: 1 }, { term: "beta tool", day: "2026-12-03", verdict: "WATCH", users: 50, rule: 1 }]);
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
    expect(r.rules).toMatchObject([{ rule: 1, from: "2026-12-01", GO: 1, WATCH: 1 }]);
    expect(r.rules[0]!.checkpoints.GO).toEqual([{ days: 7, due: 1, measured: 1, k1: 1, k10: 0, median: 2000 }, { days: 30, due: 1, measured: 1, k1: 1, k10: 1, median: 12000 }, { days: 90, due: 0, measured: 0, k1: 0, k10: 0, median: 0 }]);
    expect(r.rules[0]!.checkpoints.WATCH[0]).toEqual({ days: 7, due: 1, measured: 0, k1: 0, k10: 0, median: 0 });
    expect(record({ x: { "2026-12-01": [0, 0, 0, 0, "S", 0] } }, "2026-12-02")).toBeNull();
  });
  test("each version of the rules is counted apart, and the older one's calls stay", () => {
    const both: TermIndex = { "alpha tool": { ...idx["alpha tool"], "2026-12-26": [4, 9000, 8000, 0, "W", 60, 2], "2027-01-02": [4, 9000, 8500, 0, "W", 60, 2] }, "gamma tool": { "2026-12-26": [2, 900, 700, 0, "G", 70, 2] } };
    expect(flags(both).filter((f) => f.term === "alpha tool")).toMatchObject([{ day: "2026-12-01", rule: 1, verdict: "GO", users: 300 }, { day: "2026-12-26", rule: 2, verdict: "WATCH", users: 8000 }]);
    const r = record(both, "2027-01-05")!, old = record({ "alpha tool": idx["alpha tool"] }, "2027-01-05")!;
    expect(r.flagged).toBe(2);
    expect(r.rules.map((x) => [x.rule, x.from, x.GO, x.WATCH])).toEqual([[2, "2026-12-26", 1, 1], [1, "2026-12-01", 1, 0]]);
    expect(r.rules[0]!.checkpoints.WATCH[0]).toMatchObject({ due: 1, measured: 1, median: 8500 });
    expect(r.rules[1]!.checkpoints.GO[0]).toEqual(old.rules[0]!.checkpoints.GO[0]);
    // due under both versions, checked once
    expect(followUps({ x: { "2026-12-01": [1, 9, 9, 0, "W", 40], "2026-12-02": [1, 9, 9, 0, "W", 40, 2] } }, "2026-12-10")).toEqual(["x"]);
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
    expect(p.bands.map((b) => [b.from, b.to, b.n, b.median_users, b.k1])).toEqual([[0, 1, 2, 6000, 2], [2, 4, 0, 0, 0], [5, 14, 1, 100, 0], [15, 44, 0, 0, 0], [45, null, 0, 0, 0]]);
    expect(p.bands[0].median_pace).toBe(300);
  });
});
