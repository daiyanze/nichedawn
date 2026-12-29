/** /day/<day>: one day of the scan. An address that is not a date is no page (notFound). */
import { Html, notFound, type PageCtx, type ReadsCtx } from "../../../lean";
import type { DayData } from "../../../src/types";
import { whyText } from "../../../src/why";
import { app, bindTips, esc, fmt, go, load, q, show, title } from "../../lib/site";
import { Facts, Help, VerdictChip } from "../../components/ui";
import { pager } from "../../components/pager";
import { Gaps } from "../../components/alerts";
import { dayPicker } from "../../components/datepick";
import { Tiles, type Days } from "../../components/scanlog";
import { DAYS } from "../../lib/files";
import { shut } from "../../lib/me";

const DAY = /^\d{4}-\d\d-\d\d$/;
/** Read with the page's code when a link to it is pointed at. */
export const reads = ({ params }: ReadsCtx) => (DAY.test(params.day) ? [DAYS, `/data/runs/${params.day}/day.json`] : []);

// ---------------------------------------------------------------- helpers

const storeLink = (t: string) => `https://chromewebstore.google.com/search/${q(t)}`;

/** A table folded under a summary line: the numbers behind a chart. Columns listed in `numeric` align right. */
function Details({ summary, head, rows, numeric = [] }: { summary: string; head: string[]; rows: (string | number)[][]; numeric?: number[] }) {
  const n = (i: number) => (numeric.includes(i) ? "n" : undefined);
  return (
    <details>
      <summary>{summary}</summary>
      <table>
        <tbody>
          <tr>{head.map((h, i) => <th class={n(i)}>{h}</th>)}</tr>
          {rows.map((r) => <tr>{r.map((c, i) => <td class={n(i)}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </details>
  );
}

function hbars(pairs: [string, number][]) {
  if (!pairs.length) return `<p class="meta">No new extensions with details on this day.</p>`;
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

/** One term that passed: its verdict, why, and the extensions that already use it. */
function TermCard({ v, rows }: { v: DayData["verdicts"][number]; rows: DayData["entrants"][string] }) {
  return (
    <div class="card term">
      <h3>
        <VerdictChip v={v.verdict} /><a href={`/term?t=${q(v.term)}`}>{v.term}</a>
        <span class="meta"><Facts>{[`score ${v.score}`, <a href={storeLink(v.term)}>store search</a>, <a href={`/terms?scope=all&view=compare&t=${q(v.term)}`}>compare</a>]}</Facts></span>
      </h3>
      <p class="why">{whyText(v.reasons)}</p>
      {rows.length ? <Html html={wave(rows)} /> : <p class="meta">No entrants.</p>}
      <Details summary="Entrants table" head={["extension", "users", "days"]} rows={rows.map((r) => [r.name, fmt(r.users), r.age])} numeric={[1, 2]} />
    </div>
  );
}

export default async function dayPage({ params: { day } }: PageCtx) {
  // /day/<anything that is not a date> is no page of the site
  if (!DAY.test(day)) notFound();
  const [d, days] = await Promise.all([load<DayData>(`/data/runs/${day}/day.json`), load<Days>("/data/index/days.json")]);
  const m = d.meta;
  const shown = d.verdicts.filter((v) => v.verdict !== "SKIP");
  const ds = Object.keys(days).sort();
  const run = (file: string) => `/data/runs/${day}/${file}`;
  title(`Scan of ${day}`);
  const picker = <span id="dayp"></span> as HTMLElement;
  const body = <tbody id="vtb"></tbody> as HTMLElement, bar = <div id="vtp"></div> as HTMLElement;
  show(
    <div class="phead">
      <div>
        <h1>Scan of {day}<Help>Compared with the snapshot of {m.prev || "n/a"}; details read for {fmt(m.fresh)} new extensions. Charts: each dot is an extension with the term in its name, launched in the last 120 days (log scale). The verdict table lists Build now and Watch, then the best 30 Skips.</Help></h1>
      </div>
      <div class="right">{picker}<a class="btn" href={`/terms?day=${day}`}>Explore terms</a></div>
    </div>,
    <Tiles items={[[fmt(m.new), "new extensions since the last snapshot"], [fmt(m.checked), "terms checked"], [m.go, "terms to build now"], [m.watch, "terms to watch"]]} />,
    <h2>Build now and Watch</h2>,
    <div class="legend"><span><i style="--dot:var(--series-2)"></i>leader</span><span><i style="--dot:var(--series-1)"></i>other entrants</span></div>,
    <div class="grid2">
      {shown.length ? shown.slice(0, 24).map((v) => <TermCard v={v} rows={d.entrants[v.term] ?? []} />) : <p class="meta">Nothing passed on this day.</p>}
    </div>,
    <div class="grid2">
      <div>
        <h2>New extensions by category</h2>
        <div class="card">
          <Html html={hbars(d.cats)} />
          <Details summary="Table" head={["category", "new"]} rows={d.cats.map(([c, n]) => [c, fmt(n)])} numeric={[1]} />
        </div>
      </div>
    </div>,
    <Gaps d={d} />,
    <h2>Verdicts</h2>,
    !shut("download") && <p class="meta">
      <Facts>{[
        <a href={run("judged.csv")}>judged.csv</a>, <a href={run("report.csv")}>report.csv</a>, <a href={run("summary.md")}>summary.md</a>,
        <a href={run("new.csv")}>new extensions</a>, <a href={run("new.txt")}>new ids</a>,
      ]}</Facts>
    </p>,
    <div class="card scroll">
      <table>
        <thead><tr><th>verdict</th><th class="n">score</th><th>term</th><th>why</th><th>leader (users, days)</th></tr></thead>
        {body}
      </table>
      {bar}
    </div>,
  );
  pager(body, bar).set(d.verdicts.map((v) => (
    <tr><td><VerdictChip v={v.verdict} /></td><td class="n">{v.score}</td><td><a class="t" href={`/term?t=${q(v.term)}`}>{v.term}</a></td><td>{whyText(v.reasons)}</td><td>{v.leader}</td></tr>
  )));
  if (ds.includes(day)) dayPicker(picker, { days: ds, info: days, value: day, steps: true, align: "end", label: "Scan", onPick: (x) => go(`/day/${x}`) });
  bindTips(app);
}
