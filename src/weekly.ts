/**
 * The week in one page: terms that became GO or WATCH, the terms whose leader gained most users,
 * and the openings, over the 7 days up to the latest scan. The build writes it as /data/weekly.json.
 */
import { dayAlerts, type Alert } from "./alerts";
import type { DayData, TermIndex } from "./types";

export interface Weekly {
  from: string;
  to: string;
  /** scans in the window */
  days: number;
  new_extensions: number;
  delisted: number;
  /** GO first, then by score; one line per term (its best day) */
  terms: Alert[];
  /** leader's users on the first and last day the term was checked in the window */
  heating: { term: string; from: number; to: number; gain: number; days: number }[];
  openings: Alert[];
}

/** `days` sorted oldest first; the window is the 7 calendar days ending on the last one. */
export function weekly(days: DayData[], idx: TermIndex): Weekly | null {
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
  const best = new Map<string, Alert>();
  const rank = (a: Alert) => (a.kind === "GO" ? 1000 : 0) + (a.score ?? 0);
  for (const a of alerts) if ((a.kind === "GO" || a.kind === "WATCH") && rank(a) > rank(best.get(a.term) ?? { ...a, kind: "WATCH", score: -1 })) best.set(a.term, a);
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
    terms: [...best.values()].sort((a, b) => rank(b) - rank(a)),
    heating: heating.sort((a, b) => b.gain - a.gain).slice(0, 15),
    openings: alerts.filter((a) => a.kind !== "GO" && a.kind !== "WATCH"),
  };
}
