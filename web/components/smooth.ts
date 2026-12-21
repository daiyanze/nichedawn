/** Smooth SVG paths for trend lines and their area washes. No DOM in this file, so it can be tested. */

type Pt = readonly [number, number];
const f = (n: number) => n.toFixed(1);

/** Monotone cubic slopes (Fritsch–Carlson): the curve bends at each point but never overshoots it,
 * so a flat run stays flat and a count never dips below zero between two readings. */
function slopes(p: readonly Pt[]): number[] {
  const n = p.length, d: number[] = [], m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0] || 1));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const h0 = p[i][0] - p[i - 1][0], h1 = p[i + 1][0] - p[i][0];
    // weighted harmonic mean keeps the slope between its neighbours
    m[i] = (3 * (h0 + h1)) / ((2 * h1 + h0) / d[i - 1] + (h1 + 2 * h0) / d[i]);
  }
  return m;
}

/** The curve through the points, as SVG path commands after the first "M". */
function curve(p: readonly Pt[]): string {
  if (p.length < 3) return p.slice(1).map((q) => `L${f(q[0])},${f(q[1])}`).join("");
  const m = slopes(p);
  let s = "";
  for (let i = 0; i < p.length - 1; i++) {
    const h = (p[i + 1][0] - p[i][0]) / 3;
    s += `C${f(p[i][0] + h)},${f(p[i][1] + m[i] * h)} ${f(p[i + 1][0] - h)},${f(p[i + 1][1] - m[i + 1] * h)} ${f(p[i + 1][0])},${f(p[i + 1][1])}`;
  }
  return s;
}

/** A smooth line through the points (x ascending). */
export function smoothLine(p: readonly Pt[]): string {
  return p.length ? `M${f(p[0][0])},${f(p[0][1])}${curve(p)}` : "";
}

/** The same line closed down to `baseY`, for the area under it. */
export function smoothArea(p: readonly Pt[], baseY: number): string {
  if (p.length < 2) return "";
  return `M${f(p[0][0])},${f(baseY)}L${f(p[0][0])},${f(p[0][1])}${curve(p)}L${f(p[p.length - 1][0])},${f(baseY)}Z`;
}
