/**
 * The public reading of one term: a status, a 0–100 early score with its three parts, and tags.
 * Unlike the verdict's score (0 for everything skipped), these are worked out for every term, so any
 * term can be sorted, filtered and compared. Pure functions: the scan writes the result, the pages read it.
 */
import { JUDGE as J, NEEDS_DEVICE, OFF_LIMITS } from "./config";

export const STATUSES = ["New", "Heating", "Crowded", "Taken", "Suspected spam", "Dormant"] as const;
export type Status = (typeof STATUSES)[number];

/** A term counts as New while its first entrant is at most this many days old. */
export const NEW_DAYS = 7;

/** The three parts of the early score: how early (0–40), leader growth (0–40), room for followers (0 or 20). */
export function earlyParts(age: number, pace: number, followerPace: number, entrants: number) {
  if (entrants <= 0) return { early: 0, growth: 0, followers: 0 };
  return {
    early: Math.round((40 * Math.max(0, J.lateDays - age)) / J.lateDays),
    growth: Math.round(40 * Math.min(pace / J.leaderPace, 1)),
    followers: entrants === 1 || followerPace >= J.followerPace ? 20 : 0,
  };
}

export function earlyScore(age: number, pace: number, followerPace: number, entrants: number): number {
  if (entrants <= 0) return 0;
  const early = (40 * Math.max(0, J.lateDays - age)) / J.lateDays;
  const growth = 40 * Math.min(pace / J.leaderPace, 1);
  const followers = entrants === 1 || followerPace >= J.followerPace ? 20 : 0;
  return Math.round(early + growth + followers);
}

export function statusOf(v: { big: number; reasons: string; entrants: number; age: number; pace: number; growing?: number }): Status {
  if (v.big > 0) return "Taken";
  if (v.reasons.startsWith("spam pattern")) return "Suspected spam";
  if (v.entrants <= 0 || v.reasons.startsWith("noise")) return "Dormant";
  if (v.reasons.startsWith("crowded") || v.entrants >= J.crowdedEntrants) return "Crowded";
  if (v.age <= NEW_DAYS) return "New";
  if (v.pace >= J.followerPace || (v.growing ?? 0) > 0) return "Heating";
  return "Dormant";
}

const words = (term: string, list: string[]) => {
  const t = ` ${term.toLowerCase()} `;
  return list.some((w) => t.includes(` ${w}`) || (t.includes(w) && w.includes(" ")));
};

/**
 * Short facts about a term that are not a judgment of it, in a fixed order:
 * restricted (a category with terms-of-service risk), needs-device (cannot be tested without hardware),
 * single-publisher (every entrant comes from one publisher), no-follower (only one entrant so far),
 * followers-growing, followers-stuck.
 */
export function tagsOf(v: { term: string; entrants: number; publishers: number; followerPace: number }): string[] {
  const tags: string[] = [];
  if (words(v.term, OFF_LIMITS)) tags.push("restricted");
  if (words(v.term, NEEDS_DEVICE)) tags.push("needs-device");
  if (v.entrants >= 2 && v.publishers <= 1) tags.push("single-publisher");
  if (v.entrants === 1) tags.push("no-follower");
  if (v.entrants >= 2) tags.push(v.followerPace >= J.followerPace ? "followers-growing" : "followers-stuck");
  return tags;
}
