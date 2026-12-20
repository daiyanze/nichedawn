/**
 * Timing, with the proof next to it.
 *
 * - daysLeft: how long until the rules call a term late, from its age and the leader's pace.
 * - followUps: terms flagged GO or WATCH earlier that today's scan checks again, so that each one
 *   has a reading 7, 30 and 90 days after it was flagged.
 * - record: what became of every flagged term at those points. Nothing is picked by hand: a term is
 *   on the list because the scan flagged it, and stays there whether it grew or not.
 * - payoff: over today's waves, what entrants got by how many days after the first one they launched.
 */
import { JUDGE as J, RECORD } from "./config";
import { entrants } from "./check";
import type { Stat, TermIndex } from "./types";

const DAY = 864e5;
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);

/**
 * Days until judge.ts calls the term late: when the first entrant is older than J.lateDays, or older
 * than J.freshDays with a leader at J.lateLeader users. `by` says which of the two comes first.
 */
export function daysLeft(waveDays: number, leaderUsers: number, leaderPace: number): { days: number; by: "age" | "leader" } {
  const byAge = J.lateDays - waveDays;
  const toLate = leaderUsers >= J.lateLeader ? 0 : leaderPace > 0 ? Math.ceil((J.lateLeader - leaderUsers) / leaderPace) : Infinity;
  const byLeader = Math.max(toLate, J.freshDays - waveDays);
  return byLeader < byAge ? { days: Math.max(0, byLeader), by: "leader" } : { days: Math.max(0, byAge), by: "age" };
}

export interface Flag { term: string; day: string; verdict: "GO" | "WATCH"; users: number }

/** Every term with the first day the scan called it GO or WATCH, and the leader's users that day. */
export function flags(idx: TermIndex): Flag[] {
  const out: Flag[] = [];
  for (const [term, byDay] of Object.entries(idx)) {
    const day = Object.keys(byDay).sort().find((d) => byDay[d][4] === "G" || byDay[d][4] === "W");
    if (day) out.push({ term, day, verdict: byDay[day][4] === "G" ? "GO" : "WATCH", users: byDay[day][2] });
  }
  return out;
}

/** Flagged terms that have reached a checkpoint with no reading at or after it; oldest flags first. */
export function followUps(idx: TermIndex, today: string, cap = RECORD.followUpsPerDay): string[] {
  return flags(idx).filter((f) => {
    const age = between(f.day, today), days = Object.keys(idx[f.term]);
    return RECORD.checkpoints.some((h) => age >= h && age <= RECORD.checkpoints[RECORD.checkpoints.length - 1] + RECORD.graceDays && !days.some((d) => d >= plus(f.day, h)));
  }).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.term < b.term ? -1 : 1)).slice(0, cap).map((f) => f.term);
}

export interface Outcome extends Flag {
  /** checkpoint in days -> the leader's users at the first reading on or after it */
  at: Record<number, number>;
  /** the latest reading */
  now: number;
  now_day: string;
  /** a relevant extension had 10,000+ users at the latest reading */
  taken: boolean;
}
export interface Checkpoint {
  days: number;
  /** flagged terms old enough to have this checkpoint, and how many of them have a reading for it */
  due: number;
  measured: number;
  /** of the measured: the leader had 1,000+ / 10,000+ users, and the median of the leader's users */
  k1: number;
  k10: number;
  median: number;
}
export interface TrackRecord {
  from: string;
  to: string;
  flagged: number;
  checkpoints: { GO: Checkpoint[]; WATCH: Checkpoint[] };
  rows: Outcome[];
}

export function record(idx: TermIndex, today: string): TrackRecord | null {
  const fl = flags(idx);
  if (!fl.length) return null;
  const rows: Outcome[] = fl.map((f) => {
    const byDay = idx[f.term], days = Object.keys(byDay).sort(), last = days[days.length - 1];
    const at: Record<number, number> = {};
    for (const h of RECORD.checkpoints) {
      const d = days.find((x) => x >= plus(f.day, h));
      if (d) at[h] = byDay[d][2];
    }
    return { ...f, at, now: byDay[last][2], now_day: last, taken: byDay[last][3] > 0 };
  }).sort((a, b) => (a.day > b.day ? -1 : a.day < b.day ? 1 : b.now - a.now));
  const points = (v: Flag["verdict"]): Checkpoint[] => RECORD.checkpoints.map((h) => {
    const due = rows.filter((r) => r.verdict === v && between(r.day, today) >= h);
    const got = due.filter((r) => r.at[h] !== undefined).map((r) => r.at[h]);
    return { days: h, due: due.length, measured: got.length, k1: got.filter((u) => u >= 1000).length, k10: got.filter((u) => u >= 10000).length, median: median(got) };
  });
  return { from: rows[rows.length - 1].day, to: today, flagged: rows.length, checkpoints: { GO: points("GO"), WATCH: points("WATCH") }, rows };
}

export interface PayoffBand {
  /** launched this many days after the first entrant of its wave (to is inclusive; null = no upper end) */
  from: number;
  to: number | null;
  n: number;
  median_users: number;
  /** median of users per day since launch, which does not favour the older extension */
  median_pace: number;
  k1: number;
}
export interface Payoff {
  day: string;
  waves: number;
  bands: PayoffBand[];
  /** set when the table comes from the replay of the past year (replay.ts): the first replayed day */
  from?: string;
}

/**
 * Over the waves in today's scan (2+ entrants, the first at least RECORD.settledDays old), entrants that
 * are themselves at least RECORD.settledDays old, grouped by how late they were.
 */
export function payoff(stats: Stat[], day: string): Payoff {
  const bands: (PayoffBand & { users: number[]; pace: number[] })[] = RECORD.lagBands.map(([from, to]) => ({ from, to, n: 0, median_users: 0, median_pace: 0, k1: 0, users: [], pace: [] }));
  let waves = 0;
  for (const s of stats) {
    const e = entrants(s);
    const wave = Math.max(0, ...e.map((r) => r.age ?? 0));
    if (e.length < 2 || wave < RECORD.settledDays || s.big_rel > 0) continue;
    waves++;
    for (const r of e) {
      if ((r.age ?? 0) < RECORD.settledDays) continue;
      const lag = wave - r.age!, b = bands.find((x) => lag >= x.from && (x.to === null || lag <= x.to));
      if (b) { b.users.push(r.users); b.pace.push(r.users / Math.max(r.age!, 1)); }
    }
  }
  return { day, waves, bands: bands.map(({ users, pace, ...b }) => ({ ...b, n: users.length, median_users: median(users), median_pace: Math.round(median(pace) * 10) / 10, k1: users.filter((u) => u >= 1000).length })) };
}
