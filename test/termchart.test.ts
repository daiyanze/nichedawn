import { expect, test } from "bun:test";
import { historyIndex, scoresTo } from "../web/lib/model";
import { sparkOf, statusChanges, termChart, trendDays } from "../web/components/termchart";
import { JUDGE } from "../src/config";
import type { TermIndex } from "../src/types";

const head = "verdict,score,term,reasons,wave_days,newest_days,entrants,leader,leader_pace,best_follower_pace,max_users_relevant,n_10k_plus,status,early,s_early,s_growth,s_followers,tags";
const row = (term: string, status: string, early: number) => `WATCH,30,${term},x,5,5,2,"A (100, 5d)",12,3,100,0,${status},${early},20,20,0,`;

test("historyIndex keeps each term's status and early score per day", () => {
  const h = historyIndex([
    { day: "2026-12-18", csv: `${head}\n${row("a b", "Heating", 61)}\n` },
    { day: "2026-12-17", csv: `${head}\n${row("a b", "New", 70)}\n${row("c", "Dormant", 10)}\n` },
  ]);
  for (const days of Object.values(h)) for (const d of Object.values(days)) d.length = 2; // the score by today's rules: below
  expect(h["a b"]).toEqual({ "2026-12-17": ["New", 70], "2026-12-18": ["Heating", 61] });
  expect(h.c).toEqual({ "2026-12-17": ["Dormant", 10] });
});

test("a change of the rules is no change of the score's trend", () => {
  // the first rules gave "a b" no points for being 20 days old, today's do
  const old = (t: string) => `WATCH,30,${t},x,20,5,2,"A (100, 5d)",12,3,100,0,New,5,0,5,0,`, now = (t: string) => `WATCH,30,${t},x,21,5,2,"A (100, 5d)",12,3,100,0,New,26,21,5,0,,1,${JUDGE.rule}`;
  const h = historyIndex([{ day: "2026-12-24", csv: `${head}\n${old("a b")}\n${old("c")}\n` }, { day: "2026-12-25", csv: `${head},growing,rule\n${now("a b")}\n` }]);
  expect(h["a b"]).toEqual({ "2026-12-24": ["New", 5, 27], "2026-12-25": ["New", 26] });
  expect(scoresTo(h["a b"]).map((s) => s.score)).toEqual([27, 26]);
  // a trend that ends before the change keeps the scores of its time, so that it ends on the one shown
  expect([scoresTo(h["a b"], "2026-12-24"), scoresTo(h.c), scoresTo(undefined)]).toEqual([[{ day: "2026-12-24", score: 5 }], [{ day: "2026-12-24", score: 5 }], []]);
});

test("a small chart on a fixed scale: the same score is at the same height in every row", () => {
  const ys = (s: string) => [...s.match(/<path d="M([^"]+)"/)![1].matchAll(/,([\d.]+)/g)].map((m) => Number(m[1]));
  expect(ys(sparkOf([50, 100], 56, 22, [0, 100]))).toEqual([11, 3]);
  expect(ys(sparkOf([50, 0], 56, 22, [0, 100]))).toEqual([11, 19]);
  expect(sparkOf([100], 56, 22, [0, 100])).toContain('cy="3"');
});

const idx: TermIndex = { t: { "2026-12-17": [2, 50, 40, 0, "W", 30], "2026-12-19": [3, 90, 60, 0, "W", 40] } };
const hist = { t: { "2026-12-17": ["New", 70], "2026-12-18": ["New", 68], "2026-12-19": ["Heating", 61] } } as const;
const days = ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"];

test("trendDays starts at the term's first day and picks the measure", () => {
  const u = trendDays("t", idx, hist as never, days, "u");
  expect(u.map((d) => d.day)).toEqual(days.slice(1));
  expect(u.map((d) => d.v)).toEqual([50, undefined, 90]);
  expect(u.map((d) => d.status)).toEqual(["New", "New", "Heating"]);
  expect(trendDays("t", idx, hist as never, days, "n").map((d) => d.v)).toEqual([2, undefined, 3]);
  expect(trendDays("t", idx, hist as never, days, "e").map((d) => d.v)).toEqual([70, 68, 61]);
  expect(trendDays("nope", idx, hist as never, days, "u")).toEqual([]);
});

test("statusChanges lists only the days the status moved", () => {
  expect(statusChanges(trendDays("t", idx, hist as never, days, "u")).map((c) => [c.day, c.status])).toEqual([["2026-12-17", "New"], ["2026-12-19", "Heating"]]);
});

test("termChart draws the area, a band segment per judged day and a hover per value", () => {
  const svg = termChart(trendDays("t", idx, hist as never, days, "u"), String, 800);
  expect(svg).toContain('class="area a1"');
  expect(svg.match(/class="sb /g)?.length).toBe(3);
  expect(svg).toContain('class="sb s-heating"');
  expect(svg).toContain('data-l="Heating, early score 61"');
  expect(svg.match(/class="hit"/g)?.length).toBe(2);
  expect(termChart([], String)).toBe("");
});

import { latestRows } from "../web/lib/model";
import { change } from "../web/components/termchart";

test("latestRows keeps each term once, from its latest day, with the day last and old days padded", () => {
  const rows = latestRows([
    { day: "2026-12-18", csv: `${head}\n${row("a b", "Heating", 61)}\n` },
    { day: "2026-12-17", csv: `verdict,score,term\nSKIP,1,a b\nSKIP,2,c\n` },
  ]);
  expect(rows[0]).toEqual([...head.split(","), "day"]);
  const byTerm = Object.fromEntries(rows.slice(1).map((r) => [r[2], r]));
  expect(byTerm["a b"].at(-1)).toBe("2026-12-18");
  expect(byTerm["a b"][12]).toBe("Heating");
  expect(byTerm.c.at(-1)).toBe("2026-12-17");
  expect(byTerm.c.length).toBe(rows[0].length);
  expect(byTerm.c[12]).toBe("");
});

test("change reads users now, the 3-check change and the first day", () => {
  expect(change(idx.t)).toEqual({ users: 90, du: 40, first: "2026-12-17" });
  expect(change(undefined)).toEqual({ users: 0, du: 0, first: "" });
});
