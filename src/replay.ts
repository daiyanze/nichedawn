/**
 * The replay: the term finder run on past days, from the launch dates of the extensions in the store today,
 * and what the extensions of each term it would have found have now.
 *
 * It is not the track record. Only the finder is replayed (a term concentrated in new extensions), not the
 * verdict, which needs the daily user counts of the time. Extensions that left the store since are missing,
 * names are today's names, and user counts are today's, so the past looks tidier here than it was.
 */
import { RECORD } from "./config";
import type { Payoff, PayoffBand } from "./record";
import { find, grams } from "./terms";
import type { Item } from "./types";

export const REPLAY = { days: 365, stepDays: 7, settledDays: 30, newDays: 45, rows: 5000 };

export interface ReplayRow {
  term: string;
  /** the first replayed day the finder had it */
  day: string;
  /** extensions with the term on that day, and launched after it */
  then: number;
  after: number;
  /** the biggest extension of the wave today */
  id: string;
  name: string;
  users: number;
  /** days it launched after the wave's first */
  lag: number;
  /** the biggest one launched after `day`: what a builder starting that day was up against, or could have been */
  after_users: number;
  k1: number;
}
export interface Share { n: number; k1: number; k10: number }
export interface Replay {
  day: string;
  from: string;
  to: string;
  /** every term found, before the list is cut to REPLAY.rows */
  terms: number;
  /** terms by the users of their biggest extension today */
  leaders: Share;
  /** extensions launched after their term was found, and every extension of the same categories and months */
  late: Share;
  base: Share;
  payoff: Payoff;
  rows: ReplayRow[];
}

const DAY = 86400;
const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const median = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor((v.length - 1) / 2)] : 0);
const share = (users: number[]): Share => ({ n: users.length, k1: users.filter((u) => u >= 1000).length, k10: users.filter((u) => u >= 10000).length });

export function replay(items: Item[], today: string, r = REPLAY): Replay {
  const now = Date.parse(today + "T00:00:00Z") / 1000;
  const dated = items.filter((x) => x.created && x.created <= now).sort((a, b) => a.created! - b.created!);
  const days: number[] = [];
  for (let t = now - r.days * DAY; t <= now - r.settledDays * DAY; t += r.stepDays * DAY) days.push(t);

  // the first day each term is found
  const found = new Map<string, { t: number; then: number }>();
  let upTo = 0;
  for (const t of days) {
    while (upTo < dated.length && dated[upTo].created! <= t) upTo++;
    for (const c of find(dated.slice(0, upTo), t, r.newDays)) if (!found.has(c.term)) found.set(c.term, { t, then: c.n_new });
  }
  // the wave of each: every extension with the term launched from newDays before that day on
  const wave = new Map<string, Item[]>();
  const first = days[0] - r.newDays * DAY;
  const eligible: Item[] = [];
  for (const x of dated) {
    if (x.created! < first) continue;
    let any = false;
    for (const g of grams(x.name)) {
      const f = found.get(g);
      if (!f || x.created! < f.t - r.newDays * DAY) continue;
      (wave.get(g) ?? wave.set(g, []).get(g)!).push(x);
      any = true;
    }
    if (any || find([x], x.created! + DAY, r.newDays, 90, 1).length) eligible.push(x);
  }

  const settled = (x: Item) => now - x.created! >= r.settledDays * DAY;
  const rows: ReplayRow[] = [];
  const seen = new Set<string>();
  const late: number[] = [];
  const lateIds = new Set<string>();
  const bands: (PayoffBand & { users: number[]; pace: number[] })[] = RECORD.lagBands.map(([from, to]) => ({ from, to, n: 0, median_users: 0, median_pace: 0, k1: 0, users: [], pace: [] }));
  // one row per wave: terms found the same day that share their biggest extension are one wave, the widest term names it
  const order = [...found].sort((a, b) => a[1].t - b[1].t || b[1].then - a[1].then || a[0].length - b[0].length);
  for (const [term, f] of order) {
    const w = wave.get(term) ?? [];
    if (!w.length) continue;
    const top = w.reduce((a, b) => ((b.users ?? 0) > (a.users ?? 0) ? b : a));
    if (seen.has(top.id)) continue;
    seen.add(top.id);
    const t0 = w[0].created!;
    const after = w.filter((x) => x.created! > f.t);
    for (const x of w) {
      if (!settled(x)) continue;
      const lag = Math.floor((x.created! - t0) / DAY), b = bands.find((k) => lag >= k.from && (k.to === null || lag <= k.to));
      if (b) { b.users.push(x.users ?? 0); b.pace.push((x.users ?? 0) / Math.max((now - x.created!) / DAY, 1)); }
    }
    for (const x of after) if (settled(x) && !lateIds.has(x.id)) { lateIds.add(x.id); late.push(x.users ?? 0); }
    rows.push({ term, day: iso(f.t), then: w.length - after.length, after: after.length, id: top.id, name: top.name.slice(0, 80), users: top.users ?? 0,
      lag: Math.floor((top.created! - t0) / DAY), after_users: Math.max(0, ...after.map((x) => x.users ?? 0)), k1: w.filter((x) => (x.users ?? 0) >= 1000).length });
  }
  return {
    day: today, from: iso(days[0]), to: iso(days[days.length - 1]), terms: rows.length,
    leaders: share(rows.map((x) => x.users)), late: share(late), base: share(eligible.filter(settled).map((x) => x.users ?? 0)),
    payoff: { day: today, waves: rows.length, bands: bands.map(({ users, pace, ...b }) => ({ ...b, n: users.length, median_users: median(users), median_pace: Math.round(median(pace) * 10) / 10, k1: users.filter((u) => u >= 1000).length })) },
    rows: rows.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.users - a.users)).slice(0, r.rows),
  };
}
