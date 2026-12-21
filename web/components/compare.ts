/**
 * The Compare view of Explore (/terms; the old keyword trends page): up to three terms day by day,
 * with a crosshair that reads every term at the date under the pointer.
 */
import type { TermIndex } from "../../src/types";
import { smoothArea, smoothLine } from "./smooth";

type Esc = (s: unknown) => string;
type Fmt = (n: number | null | undefined) => string;

export const METRIC = { u: [1, "Users of new entrants (total)"], n: [0, "New entrants"], lu: [2, "Leader users"] } as const;
export type Metric = keyof typeof METRIC;

/** The chart of the selected terms (at most three), with its legend in `leg`. */
export function drawCompare(box: HTMLElement, leg: HTMLElement, sel: string[], idx: TermIndex, ds: string[], m: Metric, fmt: Fmt, esc: Esc) {
  const tip = document.getElementById("tip")!;
  leg.textContent = "";
  if (!sel.length) return void (box.innerHTML = "<p class='meta'>Tick up to 3 terms below.</p>");
  const ix = METRIC[m][0], logy = m !== "n";
  // as wide as the card allows, so the text keeps its size on a phone
  const W = Math.max(340, Math.min(900, (box.clientWidth || 900) - 24)), H = W < 600 ? 230 : 260, Lp = 48, R = W < 600 ? 100 : 150, T = 12, B = 28;
  const xi = (d: string) => Lp + (W - Lp - R) * (ds.length < 2 ? 1 : ds.indexOf(d) / (ds.length - 1));
  const raw = Math.max(logy ? 10 : 5, ...sel.flatMap((t) => ds.filter((d) => idx[t]?.[d]).map((d) => idx[t][d][ix] as number)));
  const mx = logy ? 10 ** Math.ceil(Math.log10(raw + 1)) : raw;
  const yi = (v: number) => T + (H - T - B) * (1 - (logy ? Math.log10(v + 1) / Math.log10(mx + 1) : v / mx));
  const ticks = logy ? Array.from({ length: Math.ceil(Math.log10(mx + 1)) + 1 }, (_, p) => (p ? 10 ** p : 0)).filter((v) => v <= mx) : [0, Math.round(mx / 2), mx];
  let s = `<svg${sel.length > 1 ? ' class="multi"' : ""} viewBox="0 0 ${W} ${H}" style="max-width:${W}px" role="img" aria-label="${esc(METRIC[m][1])}">`;
  for (const v of ticks) s += `<line class="gl" x1="${Lp}" x2="${W - R}" y1="${yi(v)}" y2="${yi(v)}"/><text x="${Lp - 6}" y="${yi(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  const every = Math.max(1, Math.ceil(ds.length / 8));
  ds.forEach((d, i) => { if (i % every === 0 || i === ds.length - 1) s += `<text x="${xi(d)}" y="${H - 8}" text-anchor="middle">${d.slice(5)}</text>`; });
  s += `<line class="ax" x1="${Lp}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>`;
  const ends: [number, string][] = [];
  const series = sel.map((t) => ds.filter((d) => idx[t]?.[d]).map((d) => [xi(d), yi(idx[t][d][ix] as number)] as const));
  // the washes first, so every line sits on top of every area
  series.forEach((pts, k) => { if (pts.length > 1) s += `<path class="area a${k + 1}" d="${smoothArea(pts, H - B)}"/>`; });
  series.forEach((pts, k) => {
    const t = sel[k];
    if (pts.length > 1) s += `<path class="ln s${k + 1}" d="${smoothLine(pts)}"/>`;
    for (const p of pts) s += `<circle class="pt${k + 1}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${pts.length > 20 ? 3 : 4}"/>`;
    if (pts.length) ends.push([pts[pts.length - 1][1], t]);
    leg.insertAdjacentHTML("beforeend", `<span><i class="line" style="--dot:var(--series-${k + 1})"></i>${esc(t)}</span>`);
  });
  ends.sort((a, b) => a[0] - b[0]);
  let lastY = -99;
  for (const [y0, t] of ends) { const y = Math.max(y0 + 4, lastY + 14); lastY = y; s += `<text class="lbl" x="${W - R + 8}" y="${y}">${esc(t.length > (R < 150 ? 13 : 20) ? t.slice(0, R < 150 ? 12 : 19) + "…" : t)}</text>`; }
  s += `<line class="xh" y1="${T}" y2="${H - B}" visibility="hidden"/><rect class="hitbox" x="${Lp}" y="${T}" width="${W - Lp - R}" height="${H - T - B}" fill="transparent"/></svg>`;
  box.innerHTML = s;
  const svg = box.querySelector("svg")!, xh = svg.querySelector(".xh")!, hit = svg.querySelector(".hitbox")!;
  hit.addEventListener("pointermove", (e) => {
    const ev = e as PointerEvent, r = svg.getBoundingClientRect(), px = ((ev.clientX - r.left) * W) / r.width;
    const best = ds.reduce((b, d) => (Math.abs(xi(d) - px) < Math.abs(xi(b) - px) ? d : b), ds[0]);
    xh.setAttribute("x1", String(xi(best)));
    xh.setAttribute("x2", String(xi(best)));
    xh.setAttribute("visibility", "visible");
    tip.textContent = "";
    const b = document.createElement("b");
    b.textContent = best;
    tip.append(b);
    sel.forEach((t, k) => {
      const row = document.createElement("div"), key = document.createElement("i"), v = document.createElement("strong");
      key.style.cssText = `display:inline-block;width:10px;height:2px;margin-right:6px;vertical-align:3px;background:var(--series-${k + 1})`;
      v.textContent = idx[t]?.[best] ? fmt(idx[t][best][ix] as number) : "–";
      row.append(key, v, document.createTextNode(` ${t}`));
      tip.append(row);
    });
    tip.style.display = "block";
    tip.style.left = `${Math.min(ev.clientX + 12, innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${Math.max(ev.clientY - tip.offsetHeight - 10, 8)}px`;
  });
  hit.addEventListener("pointerleave", () => { tip.style.display = "none"; xh.setAttribute("visibility", "hidden"); });
}
