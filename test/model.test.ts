// The rules behind the Terms page: reading judged.csv, status, score, filters and the link format.
import { describe, expect, test } from "bun:test";
import {
  apply, applyBase, brushText, earlyScore, fromQuery, markMoves, mostSimilar, noFilters, pageOf, parseCsv, daysLeft, pickToday, plain, fitsPrefs, hasPrefs, NO_PREFS, prefsFromText, prefsToText, similarity, statusOf, SWEET_SPOT,
  termsFromCsv, themeOf, toQuery, partsText, tagLabel, type Filters, type Term,
} from "../web/lib/model";

const CSV = `verdict,score,term,reasons,wave_days,newest_days,entrants,leader,leader_pace,best_follower_pace,max_users_relevant,n_10k_plus
WATCH,47.6,chatgpt dots,"first entrant 5 days ago; leader 23 users, 5/day; no follower yet",5,5,1,"ChatGPT Dots for Chrome – AI Web Agent & Assistant (23, 5d)",4.6,0,23,0
SKIP,0,whatsapp audio sticker,late: first entrant 19 days ago and the leader already has 6000,19,11,4,"Sticker con Audio - by SETINEB (6000, 18d)",333.3,32.4,6000,0
SKIP,0,gemini sidebar,taken: 2 relevant extensions already have 10k+ users,300,2,6,"Side ""Gem"", the bar (52000, 300d)",173,40,52000,2
SKIP,0,claude tabs,no relevant entrants,,,0,,0,0,0,0
`;

const term = (o: Partial<Term>): Term => ({
  term: "x", status: "New", score: 50, age: 3, pace: 20, followerPace: 0, entrants: 2, leader: "", leaderUsers: 0, big: 0, verdict: "SKIP", reasons: "", theme: "Other", tags: [], parts: { early: 30, growth: 0, followers: 20 }, ...o,
});

describe("judged.csv", () => {
  test("quoted cells keep commas, quotes and line breaks", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\n')).toEqual([["a", "b"], ["x, y", 'say "hi"\nthere']]);
  });

  test("rows become terms with the leader split into name and users", () => {
    const t = termsFromCsv(CSV);
    expect(t.map((x) => x.term)).toEqual(["chatgpt dots", "whatsapp audio sticker", "gemini sidebar", "claude tabs"]);
    expect(t[0]).toMatchObject({ leader: "ChatGPT Dots for Chrome – AI Web Agent & Assistant", leaderUsers: 23, age: 5, entrants: 1, pace: 4.6, status: "New", theme: "chatgpt" });
    expect(t[1]).toMatchObject({ leaderUsers: 6000, status: "Heating", theme: "whatsapp" });
    expect(t[2]).toMatchObject({ leader: 'Side "Gem", the bar', leaderUsers: 52000, status: "Taken" });
    expect(t[3]).toMatchObject({ entrants: 0, score: 0, status: "Dormant", leader: "" });
  });

  test("a skipped term still gets a score", () => {
    expect(termsFromCsv(CSV)[1].score).toBeGreaterThan(0);
  });
});

describe("score", () => {
  test("no entrants scores 0, a fresh fast-growing term with followers scores 100", () => {
    expect(earlyScore(0, 0, 0, 0)).toBe(0);
    expect(earlyScore(0, 500, 50, 3)).toBe(100);
  });

  test("older, slower and follower-less each cost points", () => {
    const base = earlyScore(2, 50, 20, 3);
    expect(earlyScore(10, 50, 20, 3)).toBeLessThan(base);
    expect(earlyScore(2, 10, 20, 3)).toBeLessThan(base);
    expect(earlyScore(2, 50, 0, 3)).toBe(base - 20);
  });

  test("a lone entrant is not marked down for having no follower", () => {
    expect(earlyScore(2, 50, 0, 1)).toBe(earlyScore(2, 50, 20, 3));
  });
});

describe("status", () => {
  const s = (o: Partial<Parameters<typeof statusOf>[0]>) => statusOf({ big: 0, reasons: "", entrants: 2, age: 30, pace: 0, ...o });
  test("each rule, in order of precedence", () => {
    expect(s({ big: 1, age: 1 })).toBe("Taken");
    expect(s({ reasons: "spam pattern: 9 entrants, median 3 users", entrants: 9 })).toBe("Suspected spam");
    expect(s({ entrants: 0 })).toBe("Dormant");
    expect(s({ reasons: "noise: nobody has users", age: 1 })).toBe("Dormant");
    expect(s({ entrants: 12, age: 1 })).toBe("Crowded");
    expect(s({ reasons: "crowded: 6 entrants", age: 1 })).toBe("Crowded");
    expect(s({ age: 7 })).toBe("New");
    expect(s({ age: 8, pace: 10 })).toBe("Heating");
    expect(s({ age: 8, pace: 9 })).toBe("Dormant");
  });
});

describe("theme", () => {
  test("the product name must be a whole word", () => {
    expect(themeOf("ChatGPT dots")).toBe("chatgpt");
    expect(themeOf("reclaude helper")).toBe("Other");
    expect(themeOf("tab sorter")).toBe("Other");
  });
});

describe("moves", () => {
  test("marks first-time terms and status changes, leaves the rest alone", () => {
    const out = markMoves(
      [term({ term: "a", status: "Heating" }), term({ term: "b" }), term({ term: "c" })],
      [term({ term: "a", status: "New" }), term({ term: "b" })],
    );
    expect(out.map((t) => t.moved)).toEqual(["Was New yesterday", undefined, "First checked today"]);
  });

  test("without a previous scan nothing is marked", () => {
    expect(markMoves([term({})], null)[0].moved).toBeUndefined();
  });
});

describe("filters", () => {
  const all = [
    term({ term: "claude tabs", status: "New", score: 70, age: 2, pace: 30, theme: "claude" }),
    term({ term: "gemini notes", status: "Heating", score: 45, age: 20, pace: 80, theme: "gemini" }),
    term({ term: "claude spam", status: "Suspected spam", score: 30, age: 3, pace: 1, theme: "claude" }),
    term({ term: "old one", status: "Taken", score: 5, age: 200, pace: 400 }),
  ];
  const f = (o: Partial<Filters>): Filters => ({ ...noFilters(), ...o });

  test("spam and dormant terms are off by default", () => {
    expect(apply(all, noFilters()).map((t) => t.term)).toEqual(["claude tabs", "gemini notes", "old one"]);
  });

  test("status, score, search and theme combine", () => {
    expect(apply(all, f({ min: 40 })).length).toBe(2);
    expect(apply(all, f({ q: " Claude " })).map((t) => t.term)).toEqual(["claude tabs"]);
    expect(apply(all, f({ theme: "claude", status: ["New", "Suspected spam"] })).length).toBe(2);
    expect(apply(all, f({ status: [] }))).toEqual([]);
  });

  test("the map box narrows the result but not the dots the map draws", () => {
    const boxed = f({ brush: { ...SWEET_SPOT } });
    expect(apply(all, boxed).map((t) => t.term)).toEqual(["claude tabs", "gemini notes"]);
    expect(applyBase(all, boxed).length).toBe(3);
  });

  test("a link reproduces the filters", () => {
    const cases: Filters[] = [
      noFilters(),
      f({ status: [], min: 60 }),
      f({ status: ["Heating", "Dormant"], q: "side panel", theme: "claude" }),
      f({ brush: { ...SWEET_SPOT } }),
      f({ brush: { ageMin: 1.5, ageMax: 9, paceMin: 12.3, paceMax: 250 } }),
    ];
    for (const c of cases) expect(fromQuery(new URLSearchParams(toQuery(c).toString()))).toEqual(c);
  });

  test("the default filters add nothing to the address, and junk in it is ignored", () => {
    expect(toQuery(noFilters()).toString()).toBe("");
    expect(fromQuery(new URLSearchParams("status=9x1&min=abc&box=1~2"))).toEqual(f({ status: ["Heating"] }));
  });

  test("the box reads as a rule", () => {
    expect(brushText(SWEET_SPOT)).toBe("first entrant at most 45 days ago, leader gaining at least 10 users a day");
  });
});

describe("more like this", () => {
  const ref = term({ term: "ref", age: 3, pace: 20, entrants: 2 });
  test("an identical term matches 100, a very different one near 0", () => {
    expect(similarity(term({ age: 3, pace: 20, entrants: 2 }), ref)).toBe(100);
    expect(similarity(term({ age: 90, pace: 2000, entrants: 12 }), ref)).toBe(0);
  });

  test("ranks closest first and leaves out the reference and terms with no entrants", () => {
    const out = mostSimilar([ref, term({ term: "far", age: 30 }), term({ term: "near", age: 4 }), term({ term: "empty", entrants: 0 })], ref);
    expect(out.map((t) => t.term)).toEqual(["near", "far"]);
    expect(out[0].match).toBeGreaterThan(out[1].match);
  });
});

describe("paging", () => {
  test("pages cover every row once", () => {
    expect(pageOf(60, 0, 25)).toEqual({ page: 0, pages: 3, from: 0, to: 25 });
    expect(pageOf(60, 2, 25)).toEqual({ page: 2, pages: 3, from: 50, to: 60 });
  });

  test("a page past the end, before the start or not a number lands on a real page", () => {
    expect(pageOf(60, 9, 25).page).toBe(2);
    expect(pageOf(60, -1, 25).page).toBe(0);
    expect(pageOf(60, NaN, 25).page).toBe(0);
  });

  test("no rows is one empty page", () => {
    expect(pageOf(0, 0, 25)).toEqual({ page: 0, pages: 1, from: 0, to: 0 });
  });
});

describe("in plain words", () => {
  test("says what is there and how long is left", () => {
    const p = plain(term({ status: "New", age: 5, entrants: 1, leaderUsers: 23, pace: 4.6 }));
    expect(p.now).toBe("First appeared 5 days ago. 1 extension so far; the biggest has 23 users and gains about 5 a day.");
    expect(p.window).toBe("About 40 days left to be early.");
  });

  test("a closed window, a taken term and an empty term each say so", () => {
    expect(plain(term({ status: "Heating", age: 46 })).window).toStartWith("Past the early window");
    expect(plain(term({ status: "Taken", age: 2 })).window).toStartWith("Taken");
    expect(plain(term({ entrants: 0 })).now).toStartWith("No new extension");
    expect(daysLeft(term({ entrants: 0 }))).toBeNull();
    expect(daysLeft(term({ age: 45 }))).toBe(0);
  });
});

describe("today's picks", () => {
  const d = (day: string, ...terms: Term[]) => ({ day, terms });
  test("open, buildable terms of the newest scan first, best score first", () => {
    const out = pickToday([d("2026-12-18",
      term({ term: "b", score: 50 }), term({ term: "a", score: 80 }), term({ term: "taken", status: "Taken", score: 99 }),
      term({ term: "spam", status: "Suspected spam", score: 90 }), term({ term: "empty", entrants: 0, score: 95 }), term({ term: "c", score: 40 }), term({ term: "d", score: 30 }))]);
    expect(out.map((t) => t.term)).toEqual(["a", "b", "c"]);
    expect(out.every((t) => t.open && t.day === "2026-12-18")).toBe(true);
  });

  test("older scans fill the gaps, but not with a term the newer scan has moved on from", () => {
    const out = pickToday([
      d("2026-12-18", term({ term: "a" }), term({ term: "gone", status: "Taken" })),
      d("2026-12-17", term({ term: "gone", score: 90 }), term({ term: "old", score: 70 }), term({ term: "a", score: 99 })),
    ]);
    expect(out.map((t) => [t.term, t.day])).toEqual([["a", "2026-12-18"], ["old", "2026-12-17"]]);
  });

  test("terms past the window come last and are marked", () => {
    const out = pickToday([d("2026-12-18", term({ term: "late", status: "Heating", age: 50, score: 90 }), term({ term: "early", age: 3, score: 10 }))]);
    expect(out.map((t) => [t.term, t.open])).toEqual([["early", true], ["late", false]]);
  });

  test("nothing buildable gives an empty list", () => {
    expect(pickToday([d("2026-12-18", term({ status: "Dormant", entrants: 0 }))])).toEqual([]);
  });
});

describe("picks for a visitor", () => {
  const day = { day: "2026-12-18", terms: [
    term({ term: "claude a", theme: "claude", score: 40, age: 3, entrants: 1 }),
    term({ term: "gemini b", theme: "gemini", score: 90, age: 12, entrants: 6 }),
    term({ term: "other c", score: 70, age: 5, entrants: 3 }),
  ] };

  test("without prefs nothing is marked and the order is by score", () => {
    const out = pickToday([day]);
    expect(out.map((t) => t.term)).toEqual(["gemini b", "other c", "claude a"]);
    expect(out.some((t) => t.fits)).toBe(false);
  });

  test("terms that fit come first and are marked; the rest still fill the list", () => {
    const out = pickToday([day], 3, { ...NO_PREFS, themes: ["claude"] });
    expect(out.map((t) => [t.term, t.fits])).toEqual([["claude a", true], ["gemini b", false], ["other c", false]]);
  });

  test("a term that fits is taken from an older scan before the newest scan's other terms", () => {
    const old = { day: "2026-12-17", terms: [term({ term: "claude old", theme: "claude", score: 20, age: 4, entrants: 2 }), term({ term: "gemini b", theme: "gemini", score: 95, age: 11, entrants: 6 })] };
    const newest = { day: "2026-12-18", terms: day.terms.filter((t) => t.theme !== "claude") };
    const out = pickToday([newest, old], 3, { ...NO_PREFS, themes: ["claude"] });
    expect(out.map((t) => [t.term, t.day, t.fits])).toEqual([["claude old", "2026-12-17", true], ["gemini b", "2026-12-18", false], ["other c", "2026-12-18", false]]);
  });

  test("time and rivals are limits a term must meet", () => {
    const t = day.terms[1];
    expect(fitsPrefs(t, { ...NO_PREFS, needDays: 2 })).toBe(true);
    expect(fitsPrefs(t, { ...NO_PREFS, needDays: 60 })).toBe(false);
    expect(fitsPrefs(t, { ...NO_PREFS, maxRivals: 5 })).toBe(false);
    expect(fitsPrefs(day.terms[0], { themes: ["claude"], needDays: 7, maxRivals: 1 })).toBe(true);
  });

  test("prefs survive being saved, and junk reads as no prefs", () => {
    const p = { themes: ["claude", "gemini"], needDays: 7, maxRivals: 5 };
    expect(prefsFromText(prefsToText(p))).toEqual(p);
    expect(prefsFromText(prefsToText(NO_PREFS))).toEqual(NO_PREFS);
    expect(hasPrefs(prefsFromText("not json"))).toBe(false);
    expect(hasPrefs(prefsFromText(null))).toBe(false);
  });
});

describe("tags and score parts", () => {
  const HEAD = "verdict,score,term,reasons,wave_days,newest_days,entrants,leader,leader_pace,best_follower_pace,max_users_relevant,n_10k_plus,status,early,s_early,s_growth,s_followers,tags";
  test("read from the scan's columns", () => {
    const [t] = termsFromCsv(`${HEAD}\nWATCH,40,x helper,why,8,8,1,"A (53, 8d)",7,0,53,0,Dormant,40,17,3,20,no-follower\n`);
    expect(t.parts).toEqual({ early: 17, growth: 3, followers: 20 });
    expect(t.tags).toEqual(["no-follower"]);
    expect(partsText(t)).toBe("How early 17 of 40 · leader growth 3 of 40 · room for followers 20 of 20");
    expect(tagLabel("no-follower")).toBe("No follower yet");
    expect(tagLabel("something-new")).toBe("something-new");
  });
  test("worked out for days the scan did not write them", () => {
    const [t] = termsFromCsv(CSV);
    expect(t.parts.early + t.parts.growth + t.parts.followers).toBeGreaterThanOrEqual(t.score - 1);
    expect(t.tags).toEqual([]);
  });
});
