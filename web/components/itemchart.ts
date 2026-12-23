/** The chart of one extension's user counts (/item). No DOM in this file, so it can be tested. */
import type { Reading } from "../../src/items";
import { smoothArea, smoothLine } from "./smooth";

const DAY = 864e5;
const t = (day: string) => Date.parse(day + "T00:00:00Z");

function niceStep(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}

/** The readings as a line over time, drawn `W` wide so the text keeps its size on a narrow screen: dates on x in proportion, users on y from zero. Each reading is a dot with its number one hover away. */
export function usersChart(h: Reading[], fmt: (n: number) => string, W = 1160, H = W < 600 ? 200 : 260): string {
  const L = 52, R = 16, T = 12, B = 26;
  const t0 = t(h[0].day), span = Math.max(t(h[h.length - 1].day) - t0, DAY);
  const step = niceStep(Math.max(...h.map((r) => r.users), 4) / 4);
  const yMax = step * Math.max(1, Math.ceil(Math.max(...h.map((r) => r.users)) / step));
  const x = (day: string) => L + ((W - L - R) * (t(day) - t0)) / span;
  const y = (v: number) => T + (H - T - B) * (1 - v / yMax);
  let s = `<svg viewBox="0 0 ${W} ${H}" style="max-width:${W}px" role="img" aria-label="Users at each reading">`;
  for (let v = 0; v <= yMax + 1e-9; v += step) s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  s += `<line class="ax" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>`;
  const pts = h.map((r) => [x(r.day), y(r.users)] as const);
  s += `<path class="area a1" d="${smoothArea(pts, H - B)}"/><path class="ln s1" d="${smoothLine(pts)}"/>`;
  // date labels: the first, the last, and those in between that have room
  let lastX = -1e9;
  h.forEach((r, i) => {
    const px = x(r.day), end = i === h.length - 1;
    if (i === 0 || end || (px - lastX > 88 && x(h[h.length - 1].day) - px > 88)) {
      if (end && px - lastX <= 70) return;
      s += `<text x="${px}" y="${H - 8}" text-anchor="${i === 0 ? "start" : end ? "end" : "middle"}">${r.day.slice(i === 0 || end ? 0 : 5)}</text>`;
      lastX = px;
    }
  });
  for (const r of h) s += `<circle class="pt1" cx="${x(r.day).toFixed(1)}" cy="${y(r.users).toFixed(1)}" r="4"/><circle class="hit" cx="${x(r.day).toFixed(1)}" cy="${y(r.users).toFixed(1)}" r="12" data-v="${fmt(r.users)} users" data-l="${r.day}"/>`;
  return s + "</svg>";
}
