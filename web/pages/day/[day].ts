/** /day/<day>: one day of the scan. An address that is not a date is no page (notFound). */
import { notFound, type PageCtx, type ReadsCtx } from "../../../lean";
import type { DayData } from "../../../src/types";
import { app, bindTips, esc, fmt, go, load, q, title } from "../../lib/site";
import { facts, help, verdictChip } from "../../components/ui";
import { pager } from "../../components/pager";
import { gapsBlock } from "../../components/alerts";
import { dayPicker } from "../../components/datepick";
import { tiles, type Days } from "../../components/scanlog";
import { DAYS } from "../../lib/files";

const DAY = /^\d{4}-\d\d-\d\d$/;
/** Read with the page's code when a link to it is pointed at. */
export const reads = ({ params }: ReadsCtx) => (DAY.test(params.day) ? [DAYS, `/data/runs/${params.day}/day.json`] : []);

// ---------------------------------------------------------------- helpers

const storeLink = (t: string) => `https://chromewebstore.google.com/search/${q(t)}`;

function details(summary: string, head: string[], rows: (string | number)[][], numeric: number[] = []) {
  const th = head.map((h, i) => `<th${numeric.includes(i) ? " class='n'" : ""}>${esc(h)}</th>`).join("");
  const tr = rows.map((r) => `<tr>${r.map((c, i) => `<td${numeric.includes(i) ? " class='n'" : ""}>${esc(c)}</td>`).join("")}</tr>`).join("");
  return `<details><summary>${esc(summary)}</summary><table><tr>${th}</tr>${tr}</table></details>`;
}

function hbars(pairs: [string, number][]) {
  if (!pairs.length) return "<p class='meta'>No new extensions with details on this day.</p>";
  const W = 640, L = 120, R = 50, row = 22, H = row * pairs.length + 6, top = Math.max(...pairs.map((p) => p[1]));
  const total = pairs.reduce((a, p) => a + p[1], 0);
  let s = `<svg viewBox="0 0 ${W} ${H}" style="max-width:${W}px" role="img" aria-label="New extensions by category">`;
  pairs.forEach(([lab, c], i) => {
    const y0 = 3 + i * row, w = ((W - L - R) * c) / top, bh = row - 6, r = Math.min(4, w / 2);
    s += `<text x="${L - 8}" y="${y0 + bh - 4}" text-anchor="end">${esc(lab)}</text>`;
    s += `<rect class="hit" x="0" y="${y0 - 2}" width="${W}" height="${row}" data-v="${fmt(c)} (${Math.round((100 * c) / total)}%)" data-l="${esc(lab)}"/>`;
    if (w > 0) s += `<path class="bar" pointer-events="none" d="M${L},${y0}H${L + w - r}Q${L + w},${y0} ${L + w},${y0 + r}V${y0 + bh - r}Q${L + w},${y0 + bh} ${L + w - r},${y0 + bh}H${L}Z"/>`;
    s += `<text class="lbl" x="${L + w + 6}" y="${y0 + bh - 4}">${fmt(c)}</text>`;
  });
  return s + "</svg>";
}

/** Entrants of one term: x = days since launch (newest right), y = users (log). The leader is orange. */
function wave(rows: { name: string; users: number; age: number }[]) {
  const W = 520, H = 200, L = 44, B = 24, T = 8, R = 10;
  const lmax = Math.ceil(Math.log10(Math.max(10, ...rows.map((r) => r.users)) + 1));
  const xmax = Math.max(7, Math.min(120, Math.max(0, ...rows.map((r) => r.age)) + 2));
  const x = (a: number) => L + ((W - L - R) * (xmax - a)) / xmax;
  const y = (u: number) => T + (H - T - B) * (1 - Math.log10(u + 1) / lmax);
  let s = `<svg viewBox="0 0 ${W} ${H}" style="max-width:${W}px" role="img" aria-label="Entrants by age and users">`;
  for (let p = 0; p <= lmax; p++) {
    const v = p ? 10 ** p - 1 : 0;
    s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(p ? 10 ** p : 0)}</text>`;
  }
  const step = xmax <= 10 ? 1 : xmax <= 60 ? 7 : 30;
  for (let a = 0; a <= xmax; a += step) s += `<text x="${x(a)}" y="${H - 6}" text-anchor="middle">${a}d</text>`;
  s += `<line class="ax" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>`;
  [...rows].reverse().forEach((r, ri) => {
    const lead = ri === rows.length - 1;
    s += `<circle class="hit" cx="${x(r.age)}" cy="${y(r.users)}" r="12" data-v="${fmt(r.users)} users, ${r.age}d old" data-l="${esc(r.name)}"/>`;
    s += `<circle class="dot${lead ? " lead" : ""}" cx="${x(r.age)}" cy="${y(r.users)}" r="5" pointer-events="none"/>`;
  });
  if (rows[0]) {
    const r = rows[0], end = x(r.age) > W * 0.6;
    s += `<text class="lbl" x="${x(r.age) + (end ? -9 : 9)}" y="${y(r.users) - 8}" text-anchor="${end ? "end" : "start"}">${esc(r.name.slice(0, 28))}</text>`;
  }
  return s + "</svg>";
}

export default async function dayPage({ params: { day } }: PageCtx) {
  // /day/<anything that is not a date> is no page of the site
  if (!DAY.test(day)) notFound();
  const [d, days] = await Promise.all([load<DayData>(`/data/runs/${day}/day.json`), load<Days>("/data/index/days.json")]);
  const m = d.meta;
  const shown = d.verdicts.filter((v) => v.verdict !== "SKIP");
  const ds = Object.keys(days).sort();
  const cards = shown.slice(0, 24).map((v) => {
    const rows = d.entrants[v.term] ?? [];
    return `<div class="card term"><h3>${verdictChip(v.verdict)}<a href="/term?t=${q(v.term)}">${esc(v.term)}</a>
<span class="meta">${facts([`score ${v.score}`, `<a href="${storeLink(v.term)}">store search</a>`, `<a href="/terms?scope=all&view=compare&t=${q(v.term)}">compare</a>`])}</span></h3><p class="why">${esc(v.reasons)}</p>
${rows.length ? wave(rows) : "<p class='meta'>No entrants.</p>"}
${details("Entrants table", ["extension", "users", "days"], rows.map((r) => [r.name, fmt(r.users), r.age]), [1, 2])}</div>`;
  });
  const vt = d.verdicts.map((v) => `<tr><td>${verdictChip(v.verdict)}</td><td class="n">${v.score}</td><td><a class="t" href="/term?t=${q(v.term)}">${esc(v.term)}</a></td><td>${esc(v.reasons)}</td><td>${esc(v.leader)}</td></tr>`);
  title(`Scan of ${day}`);
  app.innerHTML = `<div class="phead"><div><h1>Scan of ${day}${help(`Compared with the snapshot of ${esc(m.prev || "n/a")}; details read for ${fmt(m.fresh)} new extensions. Charts: each dot is an extension with the term in its name, launched in the last 120 days (log scale). The verdict table lists Build now and Watch, then the best 30 Skips.`)}</h1></div>
<div class="right"><span id="dayp"></span><a class="btn" href="/terms?day=${day}">Explore terms</a></div></div>
${tiles([["", fmt(m.new), "new extensions since the last snapshot"], ["", fmt(m.checked), "terms checked"], ["go", m.go, "terms to build now"], ["watch", m.watch, "terms to watch"]])}
<h2>Build now and Watch</h2>
<div class="legend"><span><i style="--dot:var(--series-2)"></i>leader</span><span><i style="--dot:var(--series-1)"></i>other entrants</span></div>
<div class="grid2">${cards.join("") || "<p class='meta'>Nothing passed on this day.</p>"}</div>
<div class="grid2"><div><h2>New extensions by category</h2><div class="card">${hbars(d.cats)}
${details("Table", ["category", "new"], d.cats.map(([c, n]) => [c, fmt(n)]), [1])}</div></div></div>
${gapsBlock(d)}
<h2>Verdicts</h2>
<p class="meta">${facts([`<a href="/data/runs/${day}/judged.csv">judged.csv</a>`, `<a href="/data/runs/${day}/report.csv">report.csv</a>`, `<a href="/data/runs/${day}/summary.md">summary.md</a>`, `<a href="/data/runs/${day}/new.csv">new extensions</a>`, `<a href="/data/runs/${day}/new.txt">new ids</a>`])}</p>
<div class="card scroll"><table><thead><tr><th>verdict</th><th class="n">score</th><th>term</th><th>why</th><th>leader (users, days)</th></tr></thead><tbody id="vtb"></tbody></table><div id="vtp"></div></div>`;
  pager(document.getElementById("vtb")!, document.getElementById("vtp")!).set(vt);
  if (ds.includes(day)) dayPicker(document.getElementById("dayp")!, { days: ds, info: days, value: day, steps: true, align: "end", label: "Scan", onPick: (x) => go(`/day/${x}`) });
  bindTips(app);
}
