/**
 * The trend on a term's page (/term): one measure day by day as a smooth area, with a band under it
 * that shows the term's status on each day a scan judged it. No DOM in this file, so it can be tested.
 */
import type { TermIndex } from "../../src/types";
import { scoresTo, type TermHistory } from "../lib/model";
import { smoothArea, smoothLine } from "./smooth";

const DAY = 864e5;
const t = (day: string) => Date.parse(day + "T00:00:00Z");
export const statusCls = (s: string) => "s-" + s.toLowerCase().replace(/\s+/g, "-");

function niceStep(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}

export interface TrendDay { day: string; v?: number; status?: string; early?: number }

/** `days` ascending; a day may have a value, a status, both or neither. Drawn `W` wide, users from zero; `full`: where the scale ends when the measure has an end of its own. */
export function termChart(days: TrendDay[], fmt: (n: number) => string, W = 1160, full?: number): string {
  if (!days.length) return "";
  const H = W < 600 ? 210 : 250, L = 52, R = 16, T = 12, B = 46, BAND = 10;
  const pb = H - B; // bottom of the plot, where the x axis is
  const t0 = t(days[0].day), span = Math.max(t(days[days.length - 1].day) - t0, DAY);
  const x = (day: string) => (days.length === 1 ? (L + W - R) / 2 : L + ((W - L - R) * (t(day) - t0)) / span);
  const vals = days.filter((d) => d.v !== undefined) as (TrendDay & { v: number })[];
  const top = Math.max(...vals.map((d) => d.v), 4);
  const step = full ? full / 4 : niceStep(top / 4), yMax = full ?? step * Math.max(1, Math.ceil(top / step));
  const y = (v: number) => T + (pb - T) * (1 - v / yMax);

  let s = `<svg class="tchart" viewBox="0 0 ${W} ${H}" style="max-width:${W}px" role="img" aria-label="Trend and status by day">`;
  for (let v = 0; v <= yMax + 1e-9; v += step) s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  s += `<line class="ax" x1="${L}" x2="${W - R}" y1="${pb}" y2="${pb}"/>`;

  // the status band: one segment a day, reaching halfway to the days on either side, 2px apart
  const by = pb + 6;
  days.forEach((d, i) => {
    if (!d.status) return;
    const px = x(d.day);
    const a = i ? (x(days[i - 1].day) + px) / 2 : Math.max(L, px - 8), b = i < days.length - 1 ? (px + x(days[i + 1].day)) / 2 : Math.min(W - R, px + 8);
    s += `<rect class="sb ${statusCls(d.status)}" x="${(a + 1).toFixed(1)}" y="${by}" width="${Math.max(2, b - a - 2).toFixed(1)}" height="${BAND}" rx="2" data-v="${d.day}" data-l="${d.status}${d.early === undefined ? "" : `, early score ${d.early}`}"/>`;
  });

  const pts = vals.map((d) => [x(d.day), y(d.v)] as const);
  if (pts.length > 1) s += `<path class="area a1" d="${smoothArea(pts, pb)}"/><path class="ln s1" d="${smoothLine(pts)}"/>`;

  // date labels under the band: the first, the last, and those in between that have room
  // (a narrow chart writes every date as MM-DD and the full first and last dates only when there is room)
  const narrow = W < 600, gap = narrow ? 52 : 70, wide = narrow ? gap : 100; // `wide`: beside a full date
  let lastX = -1e9;
  const ly = H - 8, lastPx = x(days[days.length - 1].day);
  days.forEach((d, i) => {
    const px = x(d.day), end = i === days.length - 1;
    if (i === 0 || end || (px - lastX > (lastX === x(days[0].day) ? wide : gap) && lastPx - px > wide)) {
      if (end && i > 0 && px - lastX <= gap) return;
      s += `<text x="${px}" y="${ly}" text-anchor="${days.length === 1 ? "middle" : i === 0 ? "start" : end ? "end" : "middle"}">${d.day.slice((i === 0 || end) && !narrow ? 0 : 5)}</text>`;
      lastX = px;
    }
  });
  const r = pts.length > 20 ? 3 : 4;
  vals.forEach((d, i) => {
    const [px, py] = pts[i];
    s += `<circle class="pt1" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${r}"/><circle class="hit" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="12" data-v="${fmt(d.v)}" data-l="${d.day}"/>`;
  });
  return s + "</svg>";
}

/** The days on which the status changed, oldest first, starting with the first day judged. */
export function statusChanges(days: TrendDay[]): { day: string; status: string; early?: number }[] {
  const out: { day: string; status: string; early?: number }[] = [];
  for (const d of days) if (d.status && d.status !== out[out.length - 1]?.status) out.push({ day: d.day, status: d.status, early: d.early });
  return out;
}

export const MEASURES = [["u", "Users of new entrants"], ["n", "New entrants"], ["lu", "Leader users"], ["e", "Early score"]] as const;
export type Measure = (typeof MEASURES)[number][0];

/** The term's days from its first scan to the latest, each with the chosen measure and the status of that day. */
export function trendDays(term: string, idx: TermIndex, hist: TermHistory, scanDays: string[], m: Measure): TrendDay[] {
  const byDay = idx[term] ?? {}, st = hist[term] ?? {}, scores = new Map(scoresTo(st).map((s) => [s.day, s.score]));
  const first = [...Object.keys(byDay), ...Object.keys(st)].sort()[0];
  if (!first) return [];
  return scanDays.filter((d) => d >= first).map((day) => {
    const r = byDay[day], h = st[day];
    const v = m === "e" ? scores.get(day) : r ? (r[m === "u" ? 1 : m === "n" ? 0 : 2] as number) : undefined;
    return { day, v, status: h?.[0], early: scores.get(day) };
  });
}

/** Users of new entrants over the days a term was checked, as a small smooth area; at 2, of the biggest new entrant alone. */
export function spark(byDay: TermIndex[string] | undefined, ds: string[], at: 1 | 2 = 1, W = 90, H = 22): string {
  return sparkOf(byDay ? ds.filter((d) => byDay[d]).map((d) => byDay[d][at]) : [], W, H);
}
/** The same from the numbers alone, oldest first. `scale`: the lowest and highest a value can be, so that charts under each other compare. */
export function sparkOf(vals: number[], W = 90, H = 22, scale?: readonly [number, number]): string {
  if (!vals.length) return "";
  if (vals.length < 2) return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMid meet"><circle cx="${W - 3}" cy="${scale ? H - 3 - ((H - 6) * (vals[0] - scale[0])) / (scale[1] - scale[0]) : H / 2}" r="2" fill="var(--series-1)"/></svg>`;
  const mx = scale?.[1] ?? Math.max(...vals, 1), mn = Math.min(...vals);
  // from a little under the lowest reading, so the wash keeps some depth when the line is flat
  const lo = scale?.[0] ?? mn - Math.max(mx - mn, 1) * 0.15;
  const pts = vals.map((v, i) => [3 + (i * (W - 6)) / (vals.length - 1), H - 3 - ((H - 6) * (v - lo)) / Math.max(mx - lo, 1)] as const);
  return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path class="area" d="${smoothArea(pts, H)}"/><path d="${smoothLine(pts)}"/></svg>`;
}

/** Users of new entrants now, and the change over the last three checks (the first and the latest of the last four). */
export function change(byDay: TermIndex[string] | undefined): { users: number; du: number; first: string } {
  const ks = byDay ? Object.keys(byDay).sort() : [];
  if (!ks.length) return { users: 0, du: 0, first: "" };
  const last = byDay![ks[ks.length - 1]], back = byDay![ks[Math.max(0, ks.length - 4)]];
  return { users: last[1], du: last[1] - back[1], first: ks[0] };
}
