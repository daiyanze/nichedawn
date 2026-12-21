import { expect, test } from "bun:test";
import type { CheckResult } from "../../src/live";
import { termsFromCsv } from "../../web/lib/model";
import { fromCheck, fromScan, newTerms, todayList, weekGrowth } from "../src/model";
import { brief, idx } from "./fixtures";

const CSV = `verdict,score,term,reasons,wave_days,newest_days,entrants,leader,leader_pace,best_follower_pace,max_users_relevant,n_10k_plus,status,early,s_early,s_growth,s_followers,tags
WATCH,37.1,chatgpt dots,"first entrant 9 days ago; leader 64 users, 7/day; no follower yet",9,9,1,"ChatGPT Dots for Chrome (64, 9d)",7.1,0,64,0,New,37,14,3,20,no-follower
WATCH,34.7,local ai privacy,"first entrant 2 days ago",2,0,4,"HushPrompt (2, 2d)",1,1,6000,0,New,35,34,0,0,followers-stuck
`;
const rows = new Map(termsFromCsv(CSV).map((t) => [t.term, t]));

test("a scan reading takes judged.csv, the brief and terms.json together", () => {
  const r = fromScan("chatgpt dots", "2026-12-20", rows.get("chatgpt dots")!, brief, idx);
  expect(r).toMatchObject({ status: "New", early: 37, verdict: "WATCH", daysLeft: 5, age: 9, firstSeen: "2026-12-11", entrants: 1, matched: 3,
    leader: { name: "ChatGPT Dots for Chrome", users: 64 }, growth: { pct: 220, days: 8 }, source: "scan" });
  expect(r.rivals.map((x) => x.launched)).toEqual(["2026-12-11", "2026-06-03"]);
});

test("the week's growth uses a reading a week back, else the earliest", () => {
  expect(weekGrowth(idx, "chatgpt dots", "2026-12-20")).toEqual({ pct: 220, days: 8, users: 64 });
  expect(weekGrowth(idx, "chatgpt dots", "2026-12-16")).toEqual({ pct: 100, days: 4, users: 40 });
  expect(weekGrowth(idx, "local ai privacy", "2026-12-20")).toBeNull();
});

test("today's new terms are the ones first checked on the newest day", () => {
  expect(newTerms(idx, "2026-12-20")).toEqual(["local ai privacy"]);
  const list = todayList(["local ai privacy", "missing"], rows, { "local ai privacy": { ...brief, days_left: 12 } });
  expect(list).toEqual([{ term: "local ai privacy", status: "New", early: 35, age: 2, entrants: 4, daysLeft: 12 }]);
});

test("an instant check reads the Worker's answer", () => {
  const c = {
    term: "chatgpt dots", day: "2026-12-20", matched: 3, counted: 3, read: 2, failed: 0, partial: false, busy: true, gap: null, brief, rows: [],
    verdict: { verdict: "WATCH", score: 37, term: "chatgpt dots", reasons: "", wave_days: 9, newest_days: 9, entrants: 1, leader: "", leader_pace: 7.1,
      best_follower_pace: 0, max_users_relevant: 64, n_10k_plus: 0, status: "New", early: 37.4, s_early: 14, s_growth: 3, s_followers: 20, tags: "" },
  } satisfies CheckResult;
  expect(fromCheck(c)).toMatchObject({ source: "live", status: "New", early: 37, daysLeft: 5, firstSeen: "2026-12-11", growth: null, busy: true, matched: 3 });
});
