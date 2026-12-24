/**
 * Verdict first: what a page says about a term before it shows any data.
 *
 * A reading is one call (Build now, Watch, Skip), one sentence that says why, and three signs kept
 * apart on purpose: is anyone asking (demand), how weak is what exists (room), is it still early
 * (timing). A single blended number hides which of the three is the problem, so none is shown.
 * The call is the scan's own verdict, the same one the track record scores later. No DOM in this file.
 */
import type { Brief } from "../../src/brief";
import { GAP, JUDGE as J, RULE1_LATE_DAYS } from "../../src/config";
import { daysLeft as clock, type Payoff, type PayoffBand } from "../../src/record";
import { daysLeft, type Term } from "./model";

/** 0 = none, 3 = strong. Three steps, because the store's rounded user counts carry no more than that. */
export type Level = 0 | 1 | 2 | 3;
export interface Sign { key: "demand" | "room" | "timing"; label: string; level: Level; fact: string }
export interface Reading {
  call: "Build now" | "Watch" | "Skip";
  tone: "go" | "watch" | "skip";
  why: string;
  signs: [Sign, Sign, Sign];
}

/** What a reading is made from, whether it comes from a row of judged.csv or from a brief. */
export interface Evidence {
  verdict: string;
  entrants: number;
  leaderUsers: number;
  /** users the leader gains a day */
  pace: number;
  /** relevant extensions with 10,000+ users */
  big: number;
  /** publishers with a growing new extension (judge.ts growers); null for days judged before the scan counted them */
  growing: number | null;
  /** the scan's reasons for its call */
  reasons: string;
  /** days left until the term is too old for Build now; null when nobody has entered */
  left: number | null;
  /** weak points of the leader seen in the store data; null when no brief was read */
  weak: number | null;
  crowded: boolean;
  spam: boolean;
  /** days since the first new extension launched; null when there is none */
  age: number | null;
  /** users of all new entrants together; null when only the leader's are known */
  total: number | null;
  /** the fastest follower's users a day; null when there is no follower */
  followerPace: number | null;
  /** the leader's weak point in a few words, "" when none shows, null when its store page was not read */
  leaderWeak: string | null;
}

/** A biggest extension under this many users still leaves fair room. */
const ROOM_USERS = 3000;
/** Days left under which the timing is weak, and fair. */
const SHORT = 7, FAIR = 21;

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const days = (v: number) => `${n(v)} day${v === 1 ? "" : "s"}`;

/** Where the biggest extension of a term is weak, as its store page shows it: the first that applies, in a few words. */
export function weakPoint(b: Brief): string {
  const l = b.rivals[0];
  if (!l) return "";
  if (l.rating !== null && (l.ratings ?? 0) >= 5 && l.rating < GAP.lowRating) return `rated ${l.rating.toFixed(1)}`;
  if ((l.updated_days ?? 0) >= 180) return `no update for ${n(l.updated_days!)} days`;
  if ((l.ratings ?? 0) < 5 && l.users >= 100) return `only ${l.ratings ?? 0} rating${l.ratings === 1 ? "" : "s"}`;
  if (!l.site) return "no website";
  return "";
}

export function evidenceOfTerm(t: Term, b?: Brief | null): Evidence {
  return {
    verdict: t.verdict, entrants: t.entrants, leaderUsers: t.leaderUsers, pace: t.pace, big: t.big, left: daysLeft(t),
    weak: b ? b.weak.length : null, crowded: t.status === "Crowded", spam: t.status === "Suspected spam",
    growing: t.growing ?? null, reasons: t.reasons,
    age: t.entrants > 0 ? t.age : null, total: b?.entrant_users ?? null, followerPace: t.entrants > 1 ? t.followerPace : null, leaderWeak: b ? weakPoint(b) : null,
  };
}

export function evidenceOfBrief(b: Brief): Evidence {
  const lead = b.rivals[0];
  return {
    verdict: b.verdict, entrants: b.entrants, leaderUsers: lead?.users ?? 0,
    // briefs written before the scan kept the pace: the leader's users over its age
    pace: b.pace ?? (b.entrants && lead?.age ? lead.users / Math.max(lead.age, 1) : 0),
    big: b.big ?? b.rivals.filter((r) => r.users >= J.takenUsers).length,
    // counted here: briefs of the first version of the rules hold days left of a shorter window
    left: b.entrants && b.wave_days !== null ? clock(b.wave_days) : null, weak: b.weak.length, growing: b.growing ?? null, reasons: b.reasons,
    crowded: b.entrants >= J.crowdedEntrants || b.reasons.startsWith("crowded"), spam: b.reasons.startsWith("spam pattern"),
    age: b.entrants ? b.wave_days : null, total: b.entrant_users ?? null, followerPace: b.entrants > 1 ? b.follower_pace ?? null : null, leaderWeak: weakPoint(b),
  };
}

export function reading(e: Evidence): Reading {
  const some = e.entrants > 0;
  const demand: Sign = {
    key: "demand", label: "Demand",
    level: !some ? 0 : e.pace >= J.leaderPace ? 3 : e.pace >= J.followerPace || e.leaderUsers >= J.minSignalUsers ? 2 : 1,
    fact: !some ? "no extension yet" : e.pace >= 1 ? `+${n(e.pace)} users a day` : "leader not growing",
  };
  const room: Sign = {
    key: "room", label: "Room",
    level: e.big > 0 || e.spam ? 0 : e.crowded ? 1 : e.leaderUsers < GAP.minUsers ? 3 : e.leaderUsers < ROOM_USERS || (e.weak ?? 0) >= 2 ? 2 : 1,
    fact: e.big > 0 ? `${n(e.big)} with 10,000+ users` : e.spam ? "spam listings" : !some ? "nobody there" : `biggest has ${n(e.leaderUsers)} users`,
  };
  const left = e.left ?? 0;
  const timing: Sign = {
    key: "timing", label: "Timing",
    level: !some || left <= 0 ? 0 : left <= SHORT ? 1 : left <= FAIR ? 2 : 3,
    fact: !some ? "no wave yet" : left > 0 ? `${days(left)} left` : `over ${J.lateDays} days old`,
  };

  const call: Reading["call"] = e.verdict === "GO" ? "Build now" : e.verdict === "WATCH" ? "Watch" : "Skip";
  const tone: Reading["tone"] = e.verdict === "GO" ? "go" : e.verdict === "WATCH" ? "watch" : "skip";
  let why: string;
  if (call === "Build now") why = `People install new extensions from ${n(Math.max(J.growPublishers, e.growing ?? 0))} publishers, and none owns the term yet.`;
  else if (call === "Watch") {
    why = e.growing !== null ? (e.big > 0 ? "People are installing, but one new extension already has 10,000+ users."
        : e.growing < J.growPublishers ? "People are installing, but only one publisher's extension so far."
        : left <= 0 ? `Several new extensions are growing, but the first one is more than ${J.lateDays} days old.`
        : e.reasons.includes("needs a device") ? "Several new extensions are growing, but this one needs a device to test."
        : "Several new extensions are growing, but most of the others have almost no users.")
      : demand.level <= 1 ? "Early and open, but demand is not proven yet."
      : timing.level <= 1 ? "There is demand, but little time is left."
      : "Promising, but one more scan should confirm it.";
  } else {
    why = e.reasons.startsWith("off-limits") ? "A restricted category: extensions like this are often taken down."
      : !some ? "Nobody has built for this term, so there is nothing to measure."
      : e.big > 0 ? "An extension with 10,000+ users already owns this term."
      : e.spam ? "Many near-identical listings with almost no users."
      : e.growing !== null ? `No new extension is growing yet: none has ${J.growUsers}+ users and gains ${J.followerPace}+ a day.`
      : e.reasons.startsWith("crowded") ? "Ten or more extensions already share this term."
      : e.reasons.startsWith("late") ? `Skipped by the first version of the rules, which called a term late after ${RULE1_LATE_DAYS} days.`
      : "Too little is happening here to act on.";
  }
  return { call, tone, why, signs: [demand, room, timing] };
}

/** The past launches that were as late as a launch `lag` days after a term's first extension. */
export function lateBand(p: Payoff | null | undefined, lag: number | null): PayoffBand | null {
  if (!p || lag === null) return null;
  return p.bands.find((b) => lag >= b.from && (b.to === null || lag <= b.to)) ?? null;
}

/** Fewer past launches than this say nothing about the odds. */
export const MIN_ODDS = 5;

/** "5–14 days", "15+ days", "0–1 days": how late the launches of a band were. */
export const bandText = (b: PayoffBand) => (b.to === null ? `${b.from}+ days` : b.from === b.to ? days(b.from) : `${b.from}–${b.to} days`);

/**
 * The start checklist: the signs that, together, make it a good moment to begin. The first four are the
 * scan's own rule for GO and must all hold (a restricted category or a needed device can still hold it back); the last two make a good moment better. `ok` is null when
 * the sign does not apply or was not measured, which counts as neither met nor missed.
 */
export interface Check { key: string; label: string; ok: boolean | null; fact: string; need: string; must: boolean }

export function checks(e: Evidence): Check[] {
  const some = e.entrants > 0, spam = e.spam || e.reasons.includes("almost no users");
  return [
    { key: "demand", label: "People install", must: true, ok: !some ? false : e.growing === null ? null : e.growing >= J.growPublishers,
      fact: !some ? "no extension yet" : e.growing === null ? "not counted that day" : e.growing === 1 ? "1 publisher is growing" : `${n(e.growing)} publishers are growing`,
      need: `${J.growPublishers} publishers with ${J.growUsers}+ users, +${J.followerPace} a day` },
    { key: "new", label: "Still early", must: true, ok: some && (e.age ?? Infinity) <= J.lateDays,
      fact: some && e.age !== null ? `first launch ${days(e.age)} ago` : "no extension yet", need: `at most ${J.lateDays} days` },
    { key: "open", label: "Nobody owns it", must: true, ok: e.big <= 0,
      fact: e.big > 0 ? `${n(e.big)} with ${n(J.takenUsers)}+ users` : `none at ${n(J.takenUsers)} users`, need: `no extension at ${n(J.takenUsers)}+` },
    { key: "real", label: "Real extensions", must: true, ok: !spam,
      fact: spam ? "near-identical listings without users" : `${n(e.entrants)} new, no spam pattern`, need: "no spam pattern" },
    { key: "followers", label: "Followers grow too", must: false, ok: e.followerPace === null ? null : e.followerPace >= J.followerPace,
      fact: e.followerPace === null ? "no follower yet" : `best follower +${n(e.followerPace)} a day`, need: `${J.followerPace}+ a day` },
    { key: "weak", label: "Leader is weak", must: false, ok: e.leaderWeak === null || !some ? null : e.leaderWeak !== "",
      fact: e.leaderWeak === null || !some ? "not read" : e.leaderWeak || "nothing shows", need: "low rating, stale, or little proof" },
  ];
}

/** How many of the must-have checks hold. */
export const mustMet = (cs: Check[]) => ({ met: cs.filter((c) => c.must && c.ok).length, of: cs.filter((c) => c.must).length });
