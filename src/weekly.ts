/**
 * The week in one page: terms that became GO or WATCH and what the latest scan says of each now, the terms whose
 * leader gained most users, and the openings, over the 7 days up to the latest scan. The build writes it as /data/weekly.json.
 */
import { dayAlerts, type Alert } from "./alerts";
import type { DayData, TermIndex, VerdictKind } from "./types";
import { scoresTo, type TermHistory } from "../web/lib/model";

/** What the latest scan that judged a term says of it. A day's own file leaves most SKIPs out, so this comes from the full lists (latestRows in web/lib/model.ts). */
export interface Now { term: string; verdict: string; score: number; reasons: string; seen?: string }

/** A term that became GO or WATCH in the window, with the call, score and reasons of the latest scan that judged it. */
export interface WeekTerm extends Omit<Alert, "kind" | "id"> {
  /** the first day in the window it became GO or WATCH */
  day: string;
  /** the call now: SKIP when it no longer holds */
  kind: VerdictKind;
  score: number;
  /** the day of the scan that the call, score and reasons are from: `to`, unless the term has not been checked since */
  read: string;
  /** its score at each scan that judged it, oldest first, the last one `score` */
  scores: number[];
}

export interface Weekly {
  from: string;
  to: string;
  /** scans in the window */
  days: number;
  new_extensions: number;
  delisted: number;
  /** GO first, then WATCH, then SKIP, each by score; one line per term */
  terms: WeekTerm[];
  /** leader's users on the first and last day the term was checked in the window */
  heating: { term: string; from: number; to: number; gain: number; days: number }[];
  openings: Alert[];
}

/** `days` sorted oldest first; the window is the 7 calendar days ending on the last one. `now` has every term once, `hist` its scores day by day. */
export function weekly(days: DayData[], idx: TermIndex, now: Now[], hist: TermHistory = {}): Weekly | null {
  const last = days[days.length - 1];
  if (!last) return null;
  const from = new Date(Date.parse(last.day) - 6 * 864e5).toISOString().slice(0, 10);
  const alerts: Alert[] = [];
  let neu = 0, gone = 0, n = 0;
  days.forEach((d, i) => {
    if (d.day < from) return;
    n++;
    neu += d.meta.new || 0;
    gone += d.meta.gone || 0;
    alerts.push(...dayAlerts(d, i ? days[i - 1] : null));
  });
  // days run oldest first: the first call of the window stays
  const called = new Map<string, string>();
  for (const a of alerts) if ((a.kind === "GO" || a.kind === "WATCH") && !called.has(a.term)) called.set(a.term, a.day);
  const terms = now.filter((t) => called.has(t.term)).map((t): WeekTerm => (
    { day: called.get(t.term)!, kind: t.verdict as VerdictKind, term: t.term, score: t.score, text: t.reasons, read: t.seen ?? last.day, scores: scoresTo(hist[t.term], t.seen ?? last.day).map((s) => s.score) }));
  const ORDER: Record<VerdictKind, number> = { GO: 0, WATCH: 1, SKIP: 2 };
  const heating: Weekly["heating"] = [];
  for (const [term, byDay] of Object.entries(idx)) {
    const ds = Object.keys(byDay).filter((d) => d >= from && d <= last.day).sort();
    if (ds.length < 2) continue;
    const a = byDay[ds[0]][2], b = byDay[ds[ds.length - 1]][2];
    // a leader with 10k+ users is an old extension, not a wave
    if (b > a && byDay[ds[ds.length - 1]][3] === 0) heating.push({ term, from: a, to: b, gain: b - a, days: ds.length });
  }
  return {
    from, to: last.day, days: n, new_extensions: neu, delisted: gone,
    terms: terms.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || b.score - a.score),
    heating: heating.sort((a, b) => b.gain - a.gain).slice(0, 15),
    openings: alerts.filter((a) => a.kind !== "GO" && a.kind !== "WATCH"),
  };
}
