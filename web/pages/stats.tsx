/** /stats (the Scan log): the scan's own record, day by day, with its charts. */
import { Html } from "../../lean";
import { app, bindTips, fmt, go, load, q, show, title } from "../lib/site";
import { pager } from "../components/pager";
import { dayPicker, rangePicker } from "../components/datepick";
import { Tiles, type Days } from "../components/scanlog";
import { DAYS } from "../lib/files";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [DAYS];

function niceStep(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}

const barPath = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

// ---------------------------------------------------------------- charts

function barsByDay(history: [string, number][], W = 1000, H = 190) {
  if (!history.length) return "<p class='meta'>No runs yet.</p>";
  const L = 48, B = 26, T = 10;
  const max = Math.max(...history.map((h) => h[1]));
  const step = niceStep(max / 4);
  const yMax = step * Math.max(1, Math.ceil(max / step));
  const y = (v: number) => T + (H - T - B) * (1 - v / yMax);
  const slot = (W - L) / history.length, bw = Math.max(Math.min(slot - 2, 28), 2);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="days" role="img" aria-label="New extensions per day">`;
  for (let v = 0; v <= yMax + 1e-9; v += step)
    s += `<line class="gl" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  // counted from the latest day, so that one has its date and no other stands too close to it
  const every = Math.max(1, Math.ceil(history.length / Math.min(10, W / 80)));
  history.forEach(([d, v], i) => {
    const x = L + i * slot + (slot - bw) / 2, h = H - B - y(v);
    s += `<a href="/day/${d}"><rect class="hit" x="${L + i * slot}" y="${T}" width="${slot}" height="${H - T - B}" data-v="${fmt(v)} new" data-l="${d}"/></a>`;
    if (h > 0) s += `<path class="bar${i === history.length - 1 ? " on" : ""}" d="${barPath(x, y(v), bw, h)}" pointer-events="none"/>`;
    if ((history.length - 1 - i) % every === 0) s += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${d.slice(5)}</text>`;
  });
  return s + `<line class="ax" x1="${L}" x2="${W}" y1="${H - B}" y2="${H - B}"/></svg>`;
}

// ---------------------------------------------------------------- pages

export default async function overview() {
  const days = await load<Days>("/data/index/days.json");
  const ds = Object.keys(days).sort();
  if (!ds.length) return show(<h1>Scan log</h1>, <p class="meta">No finished scan yet.</p>);
  const latest = ds[ds.length - 1], m = days[latest];
  const sum = (k: "go" | "watch") => ds.reduce((a, d) => a + (days[d][k] || 0), 0);
  title("Scan log");
  const dayHost = <span id="day"></span> as HTMLElement, spanHost = <span id="span"></span> as HTMLElement;
  const body = <tbody id="daysb"></tbody> as HTMLElement, bar = <div id="daysp"></div> as HTMLElement;
  show(
    <h1>Scan log</h1>,
    <Tiles items={[[fmt(m.new), `new extensions on ${latest}`], [ds.length, "days scanned"], [sum("go"), "terms to build now, all days"], [sum("watch"), "terms to watch, all days"]]} />,
    <div class="hrow"><h2>New extensions per day</h2><span class="right"><span class="lab">Open a day</span>{dayHost}</span></div>,
    <div class="card"><Html html={barsByDay(ds.slice(-30).map((d) => [d, days[d].new || 0]), app.clientWidth < 640 ? 340 : 1000)} /></div>,
    <div class="hrow"><h2>Every day</h2>{spanHost}</div>,
    <div class="card scroll">
      <table id="days">
        <thead><tr><th>day</th><th class="n">new</th><th class="n">delisted</th><th class="n">terms checked</th><th class="n">build now</th><th class="n">watch</th><th>top term</th></tr></thead>
        {body}
      </table>
      {bar}
    </div>,
  );
  const DayRow = ({ d }: { d: string }) => {
    const x = days[d];
    return (
      <tr>
        <td><a class="t mono" href={`/day/${d}`}>{d}</a></td>
        <td class="n">{fmt(x.new)}</td><td class="n">{fmt(x.gone)}</td><td class="n">{fmt(x.checked)}</td>
        <td class="n">{x.go || 0}</td><td class="n">{x.watch || 0}</td>
        <td>{x.top ? <a href={`/term?t=${q(x.top)}`}>{x.top}</a> : ""}</td>
      </tr>
    );
  };
  const dayPages = pager(body, bar);
  dayPicker(dayHost, { days: ds, info: days, value: latest, label: "Open a day", onPick: (d) => go(`/day/${d}`) });
  const range = (f: string, t: string) => dayPages.set([...ds].reverse().filter((d) => d >= f && d <= t).map((d) => <DayRow d={d} />));
  rangePicker(spanHost, { days: ds, info: days, from: ds[0], to: latest, label: "Days to list", align: "end", onPick: range });
  range(ds[0], latest);
  bindTips(app);
}
