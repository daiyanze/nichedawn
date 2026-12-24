// Past days get the reading columns without their verdicts being touched.
import { describe, expect, test } from "bun:test";
import { parseCsv } from "../src/csv";
import { judge } from "../src/judge";
import { addReading } from "../scripts/rescore";

const OLD = `verdict,score,term,reasons,wave_days,newest_days,entrants,leader,leader_pace,best_follower_pace,max_users_relevant,n_10k_plus
WATCH,39.8,chatgpt dots,"first entrant 8 days ago; leader 53 users, 7/day; no follower yet",8,8,1,"ChatGPT Dots (53, 8d)",6.6,0,53,0
SKIP,0,muse ai,taken: 1 relevant extension(s) with 10000+ users,94,2,17,"Muse (1000000, 94d)",10638,300,1000000,1
SKIP,0,video downloader,off-limits category: download,3,1,2,"A (10, 3d)",3,1,10,0
`;

describe("rescore", () => {
  test("adds the six columns and leaves the published ones as they were", () => {
    const next = addReading(OLD)!;
    const [head, ...rows] = parseCsv(next);
    expect(head.slice(-6)).toEqual(["status", "early", "s_early", "s_growth", "s_followers", "tags"]);
    const old = parseCsv(OLD);
    rows.forEach((r, i) => expect(r.slice(0, 12)).toEqual(old[i + 1]));
    expect(rows[0].slice(-6)).toEqual(["Dormant", "56", "33", "3", "20", "no-follower"]);
    expect(rows[1][12]).toBe("Taken");
    expect(rows[2][17]).toBe("restricted|followers-stuck");
  });
  test("a day that already has them is left alone", () => {
    expect(addReading(addReading(OLD)!)).toBeNull();
    expect(addReading("")).toBeNull();
  });
  test("gives what the scan itself writes for the same numbers", () => {
    const v = judge({ q: "x helper", rows: [{ name: "A", users: 53, age: 8, rel: true, reln: true, site: "a.example" }], big_rel: 0, max_rel: 53, n: 1, n_rel: 1, max_all: 0, n_new: 0, new_users: 0, new_max: 0, min_age: null });
    const row = parseCsv(addReading(`verdict,score,term,reasons,wave_days,newest_days,entrants,leader,leader_pace,best_follower_pace,max_users_relevant,n_10k_plus\n${v.verdict},${v.score},${v.term},"${v.reasons}",${v.wave_days},${v.newest_days},${v.entrants},x,${v.leader_pace},${v.best_follower_pace},${v.max_users_relevant},${v.n_10k_plus}\n`)!)[1];
    expect(row.slice(-6)).toEqual([v.status, String(v.early), String(v.s_early), String(v.s_growth), String(v.s_followers), v.tags]);
  });
});
