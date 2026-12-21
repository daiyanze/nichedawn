/**
 * The Terms page (/terms, "Explore"): every term of one scan, or every term of the last 30 days (scope=all),
 * with one set of filters and six ways to look at it: a table, the opportunity map (drag a box to select),
 * lifecycle lanes, the theme map, "more like this" and Compare (up to three terms day by day; the old /trends page).
 * The filters and the view live in the address, so a link reopens the same screen.
 */
import { ic } from "../components/icons";
import type { DayMeta, TermIndex } from "../../src/types";
import {
  apply, applyBase, brushText, plain, fromQuery, inBrush, markMoves, mostSimilar, noFilters, partsText, STATUSES, SWEET_SPOT, tagLabel, termsFromCsv, toQuery,
  type Brush, type Filters, type Status, type Term,
} from "../lib/model";
import { computed, effect, Html, signal, type Child } from "../../lean";
import { Facts, Help, plural } from "../components/ui";
import { pager } from "../components/pager";
import { dayPicker } from "../components/datepick";
import { drawCompare, METRIC, type Metric } from "../components/compare";
import { change, spark } from "../components/termchart";
import { app, bindTips, esc, fmt, load, request, show, title } from "../lib/site";
import { DAYS, TERMS } from "../lib/files";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [DAYS, TERMS];


type View = "table" | "map" | "lanes" | "themes" | "similar" | "compare";
const VIEWS: [View, string, string][] = [
  ["table", "Table", "Every term that passes the filters, best score first. Click a column to sort."],
  ["map", "Opportunity map", "Up = the leader gains more users a day. Right = appeared more recently. Drag a box to select."],
  ["lanes", "Lanes", "One lane per status. Terms move to the right as a niche fills up."],
  ["themes", "Theme map", "Terms grouped by the product they are about. Bigger = leader growing faster, darker = higher score."],
  ["similar", "More like this", "Pick a term and rank the others by how much they resemble it today."],
  ["compare", "Compare", "Tick up to 3 terms and follow them day by day."],
];
const LANE_RULE: Record<Status, string> = {
  New: "First entrant at most 7 days ago",
  Heating: "Leader gaining 10+ users a day, nobody at 10k yet",
  Crowded: "10 or more entrants share the term",
  Taken: "An extension with 10,000+ users already has this term",
  "Suspected spam": "Many entrants with almost no users",
  Dormant: "No entrants, or nobody is growing",
};
const cls = (s: Status) => "s-" + s.toLowerCase().replace(/\s+/g, "-");
const text = async (url: string) => {
  const r = await request(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
};

const TermLink = ({ t }: { t: Term }) => <a href={`/term?t=${encodeURIComponent(t.term)}`}>{t.term}</a>;
const StatusChip = ({ s }: { s: Status }) => <span class={`chipst ${cls(s)}`} title={LANE_RULE[s]}><i></i>{s}</span>;
const Meter = ({ v, wide = false }: { v: number; wide?: boolean }) => <span class={wide ? "meter wide dark" : "meter"}><i style={`width:${v}%`}></i></span>;
const DuCell = ({ t }: { t: Term }) => <td class={{ "n mono": true, up: (t.du ?? 0) > 0 }}>{t.du ? (t.du > 0 ? "+" : "") + fmt(t.du) : "–"}</td>;
const Spark = ({ t, idx, ds }: { t: Term; idx: TermIndex; ds: string[] }) => <span class="sparkn"><Html html={spark(idx[t.term], ds)} /><span class="mono">{fmt(t.users)}</span></span>;

export default async function termsPage() {
  const days = await load<Record<string, DayMeta>>("/data/index/days.json");
  const ds = Object.keys(days).sort();
  if (!ds.length) return show(<h1>Terms</h1>, <p class="meta">No finished scan yet.</p>);

  const params = new URLSearchParams(location.search);
  const scopeAll = params.get("scope") === "all";
  const day = ds.includes(params.get("day") ?? "") ? params.get("day")! : ds[ds.length - 1];
  const before = ds[ds.indexOf(day) - 1];
  const [csv, prevCsv, idx] = await Promise.all([
    text(scopeAll ? "/data/index/latest.csv" : `/data/runs/${day}/judged.csv`),
    !scopeAll && before ? text(`/data/runs/${before}/judged.csv`).catch(() => null) : null,
    load<TermIndex>("/data/index/terms.json").catch(() => ({} as TermIndex)),
  ]);
  const all = (scopeAll ? termsFromCsv(csv) : markMoves(termsFromCsv(csv), prevCsv ? termsFromCsv(prevCsv) : null))
    .map((t) => { const ch = change(idx[t.term]); return { ...t, users: ch.users, du: ch.du, first: ch.first }; });
  const latest = ds[ds.length - 1];

  // what the screen shows, as signals: a change redraws the parts that read it, and the address follows
  const f = signal<Filters>(fromQuery(params));
  const set = (part: Partial<Filters>) => (f.value = { ...f.value, ...part });
  const view = signal<View>(VIEWS.some((v) => v[0] === params.get("view")) ? (params.get("view") as View) : "table");
  const ref = signal(params.get("ref") ?? "");
  const sort = signal<{ key: keyof Term; dir: number }>({ key: "score", dir: -1 });
  const metric = signal<Metric>(params.get("m") === "n" || params.get("m") === "lu" ? (params.get("m") as Metric) : "u");
  const sel = signal(params.getAll("t").filter((t) => idx[t]).slice(0, 3));
  const rows = computed(() => apply(all, f.value).sort((a, b) => b.score - a.score));
  const base = computed(() => applyBase(all, { ...f.value, status: [...STATUSES] }));
  const seenText = (t: Term) => (t.seen === latest ? "latest" : t.seen ?? "");

  title("Terms");
  const themeNames = [...new Set(all.map((t) => t.theme))].sort((x, y) => Number(x === "Other") - Number(y === "Other") || x.localeCompare(y));
  // a theme from a link that this scan does not have still shows as the choice
  if (f.value.theme && !themeNames.includes(f.value.theme)) themeNames.push(f.value.theme);

  // ------------------------------------------------------------ views

  function table(rows: Term[]) {
    const cols: [keyof Term, string, boolean][] = [["term", "term", false], ["status", "status", false], ["score", "score", true], ["users", "users trend", true], ["du", "3-check change", true],
      ["age", "first entrant", true], ["entrants", "entrants", true], ["leaderUsers", "leader users", true], ["pace", "per day", true], ...(scopeAll ? [["seen", "last checked", true] as [keyof Term, string, boolean]] : [])];
    const { key, dir } = sort.value;
    const sorted = [...rows].sort((a, b) => { const A = a[key]!, B = b[key]!; return (A < B ? -1 : A > B ? 1 : 0) * dir || b.score - a.score; });
    const resort = (k: keyof Term) => (sort.value = { key: k, dir: key === k ? -dir : k === "term" || k === "status" ? 1 : -1 });
    const tbody = <tbody id="ttb"></tbody> as HTMLElement, bar = <div id="ttp"></div> as HTMLElement;
    const card = (
      <div class="card scroll">
        <table class="terms">
          <thead><tr>{cols.map(([k, n, numeric]) => <th class={{ sort: true, n: numeric }} aria-sort={key === k ? (dir > 0 ? "ascending" : "descending") : "none"} onClick={() => resort(k)}>{n}</th>)}</tr></thead>
          {tbody}
        </table>
        {bar}
        {sorted.length ? "" : <p class="meta">No term passes these filters.</p>}
      </div>
    );
    pager(tbody, bar).set(sorted.map((t) => (
      <tr title={`${plain(t).now} ${plain(t).window}`}>
        <td>
          <div class="tname"><TermLink t={t} />{t.moved ? <span class="moved">{t.moved}</span> : ""}</div>
          <div class="meta small">{t.leader}</div>
          {t.tags.length ? <div class="meta small"><Facts>{t.tags.map(tagLabel)}</Facts></div> : ""}
        </td>
        <td><StatusChip s={t.status} /></td>
        <td class="n" title={partsText(t)}><Meter v={t.score} /><b class="mono">{t.score}</b></td>
        <td class="n nw"><Spark t={t} idx={idx} ds={ds} /></td>
        <DuCell t={t} />
        <td class="n mono">{t.entrants ? t.age + " d" : "–"}</td><td class="n mono">{t.entrants}</td>
        <td class="n mono">{fmt(t.leaderUsers)}</td><td class="n mono up">{t.pace ? "+" + fmt(t.pace) : "–"}</td>
        {scopeAll ? <td class="n mono nw">{seenText(t)}</td> : null}
      </tr>
    )));
    return card;
  }

  function map(rows: Term[]) {
    const fv = f.value;
    const dots = applyBase(all, fv).filter((t) => t.entrants > 0);
    const W = 760, H = 400, L = 54, R = 16, T = 16, B = 40;
    const ageMax = Math.max(14, Math.min(120, Math.max(0, ...dots.map((t) => t.age)) + 2));
    const lmax = Math.max(2, Math.ceil(Math.log10(Math.max(1, ...dots.map((t) => t.pace)) + 1)));
    const x = (age: number) => L + ((W - L - R) * (ageMax - Math.min(age, ageMax))) / ageMax;
    const y = (p: number) => T + (H - T - B) * (1 - Math.log10(Math.max(p, 0) + 1) / lmax);
    const ageAt = (px: number) => Math.max(0, ageMax - ((px - L) / (W - L - R)) * ageMax);
    const paceAt = (py: number) => Math.max(0, 10 ** ((1 - (py - T) / (H - T - B)) * lmax) - 1);
    const box = (b: Brush) => { const x0 = x(b.ageMax), x1 = x(b.ageMin), y0 = y(Math.min(b.paceMax, 10 ** lmax)), y1 = y(b.paceMin); return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) }; };
    let s = `<svg id="mapsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Terms by age of the first entrant and leader growth per day. The same terms are listed beside the chart.">`;
    for (let p = 0; p <= lmax; p++) { const v = p ? 10 ** p - 1 : 0; s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${p ? fmt(10 ** p) : 0}</text>`; }
    const step = ageMax <= 21 ? 7 : ageMax <= 60 ? 14 : 30;
    for (let a = 0; a <= ageMax; a += step) s += `<text x="${x(a)}" y="${H - B + 18}" text-anchor="middle">${a} d</text>`;
    s += `<text x="${L}" y="${H - 4}">older</text><text class="lbl" x="${W - R}" y="${H - 4}" text-anchor="end">first entrant today →</text>`;
    const b0 = fv.brush ? box(fv.brush) : null;
    s += `<rect id="brush" class="brush" rx="6" x="${b0?.x ?? 0}" y="${b0?.y ?? 0}" width="${b0?.w ?? 0}" height="${b0?.h ?? 0}"${b0 ? "" : ' visibility="hidden"'}/>`;
    for (const t of [...dots].sort((a, b) => Number(inBrush(a, fv.brush)) - Number(inBrush(b, fv.brush)))) {
      const on = inBrush(t, fv.brush);
      s += `<circle class="mdot ${on ? cls(t.status) : "off"}" cx="${x(t.age).toFixed(1)}" cy="${y(t.pace).toFixed(1)}" r="${(4 + Math.min(t.entrants, 12) * 0.8).toFixed(1)}" data-v="${esc(t.term)}" data-l="${t.status}, score ${t.score}, ${t.age} d, +${fmt(t.pace)}/day, ${t.entrants} ${plural(t.entrants, "entrant")}"/>`;
    }
    rows.filter((t) => t.entrants > 0).slice(0, 4).forEach((t, i) => {
      const right = x(t.age) > W * 0.7;
      s += `<text class="lbl" pointer-events="none" x="${x(t.age) + (right ? -10 : 10)}" y="${y(t.pace) + (i % 2 ? 18 : -9)}" text-anchor="${right ? "end" : "start"}">${esc(t.term.slice(0, 28))}</text>`;
    });
    s += "</svg>";
    const chart = <div class="card"><Html html={s} /></div> as HTMLElement;
    const out = (
      <div class="split">
        <div class="grow">
          {chart}
          <div class="fbar">
            <button type="button" id="sweet" class="primary" onClick={() => set({ brush: { ...SWEET_SPOT } })}>Sweet spot</button>
            <button type="button" id="unbrush" onClick={() => set({ brush: null })}>Clear selection</button>
            <span class="meta small right">{fv.brush ? brushText(fv.brush) : "Drag to select"}</span>
          </div>
        </div>
        <div class="card side">
          <div class="sidehead"><span class="lab">{fv.brush ? "In your selection" : "All matching terms"}</span><b class="mono">{rows.length}</b></div>
          {rows.slice(0, 12).map((t) => (
            <div class="srow">
              <div>
                <div class="tname"><TermLink t={t} /></div>
                <div class="meta small"><Facts>{[<StatusChip s={t.status} />, ...(t.entrants ? [`${t.age} d`, `+${fmt(t.pace)}/day`] : ["no entrants"])]}</Facts></div>
              </div>
              <b class="mono">{t.score}</b>
            </div>
          ))}
          {rows.length > 12 ? <p class="meta small">and {rows.length - 12} more in the table view.</p> : ""}
          {rows.length ? "" : <p class="meta">Nothing here.</p>}
        </div>
      </div>
    ) as HTMLElement;
    bindTips(out);

    // drag a box on the chart to select the terms inside it
    const svg = chart.querySelector<SVGSVGElement>("#mapsvg")!, rect = svg.querySelector<SVGRectElement>("#brush")!;
    const at = (e: PointerEvent) => { const r = svg.getBoundingClientRect(); return { px: Math.max(L, Math.min(W - R, ((e.clientX - r.left) * W) / r.width)), py: Math.max(T, Math.min(H - B, ((e.clientY - r.top) * H) / r.height)) }; };
    let start: { px: number; py: number } | null = null;
    svg.addEventListener("pointerdown", (e) => { start = at(e); svg.setPointerCapture(e.pointerId); e.preventDefault(); });
    svg.addEventListener("pointermove", (e) => {
      if (!start) return;
      const p = at(e);
      rect.setAttribute("x", String(Math.min(start.px, p.px))); rect.setAttribute("y", String(Math.min(start.py, p.py)));
      rect.setAttribute("width", String(Math.abs(p.px - start.px))); rect.setAttribute("height", String(Math.abs(p.py - start.py)));
      rect.setAttribute("visibility", "visible");
    });
    svg.addEventListener("pointerup", (e) => {
      if (!start) return;
      const p = at(e), s0 = start;
      start = null;
      if (Math.abs(p.px - s0.px) < 6 && Math.abs(p.py - s0.py) < 6) set({ brush: null });
      else set({ brush: { ageMin: ageAt(Math.max(s0.px, p.px)), ageMax: ageAt(Math.min(s0.px, p.px)), paceMin: paceAt(Math.max(s0.py, p.py)), paceMax: paceAt(Math.min(s0.py, p.py)) } });
    });
    return out;
  }

  function lanes(rows: Term[]) {
    const shown = STATUSES.filter((s) => f.value.status.includes(s));
    const only = (s: Status) => { view.value = "table"; set({ status: [s] }); };
    return (
      <div class="lanes">
        {shown.length ? shown.map((s) => {
          const cards = rows.filter((t) => t.status === s).sort((a, b) => Number(!!b.moved) - Number(!!a.moved) || b.score - a.score);
          return (
            <section class="lane">
              <h2 class={cls(s)} title={LANE_RULE[s]}><i></i>{s}<span class="mono meta">{cards.length}</span></h2>
              {cards.slice(0, 8).map((t) => (
                <div class="lcard">
                  {t.moved ? <span class="moved" title="Changed since the previous scan">{t.moved}</span> : ""}
                  <div class="lrow"><span class="tname"><TermLink t={t} /></span><b class="mono">{t.score}</b></div>
                  <div class="meta small">{t.entrants ? <Facts>{[`${t.age} d`, `${t.entrants} ${plural(t.entrants, "entrant")}`, `+${fmt(t.pace)}/day`]}</Facts> : "no entrants"}</div>
                </div>
              ))}
              {cards.length > 8 ? <button type="button" class="linkbtn" onClick={() => only(s)}>Show all {cards.length}</button> : ""}
              {cards.length ? "" : <p class="meta small">–</p>}
            </section>
          );
        }) : <p class="meta">Switch at least one status on.</p>}
      </div>
    );
  }

  function themes(rows: Term[]) {
    const groups = new Map<string, Term[]>();
    for (const t of rows) groups.set(t.theme, [...(groups.get(t.theme) ?? []), t]);
    const order = [...groups.entries()].sort((a, b) => Number(a[0] === "Other") - Number(b[0] === "Other") || Math.max(...b[1].map((t) => t.score)) - Math.max(...a[1].map((t) => t.score)));
    const shade = (v: number) => (v >= 80 ? 4 : v >= 60 ? 3 : v >= 40 ? 2 : v >= 20 ? 1 : 0);
    const out = (
      <>
        <div class="card tmap">
          {order.length ? order.map(([name, ts]) => {
            const w = Math.min(6, Math.max(2, ts.length));
            return (
              <section style={`flex:${w} 1 ${w * 90}px`}>
                <button type="button" class="thead2" onClick={() => set({ theme: f.value.theme === name ? "" : name })}><span>{name}</span><span class="mono meta">{ts.length}</span></button>
                <div class="tiles2">
                  {[...ts].sort((a, b) => b.pace - a.pace || b.score - a.score).slice(0, 14).map((t) => {
                    const g = 1 + Math.round(Math.log10(t.pace + 1) * 2);
                    return (
                      <a class={`tile2 sh${shade(t.score)}`} style={`flex:${g} 1 ${70 + g * 16}px`} href={`/term?t=${encodeURIComponent(t.term)}`} data-v={t.term} data-l={`${t.status}, score ${t.score}, +${fmt(t.pace)}/day`}>
                        <span translate="no">{t.term}</span><b class="mono">{t.score}</b>
                      </a>
                    );
                  })}
                  {ts.length > 14 ? <span class="meta small">+{ts.length - 14} more</span> : ""}
                </div>
              </section>
            );
          }) : <p class="meta">No term passes these filters.</p>}
        </div>
        <div class="legend">
          <span class="lab">Score</span>
          {[0, 1, 2, 3, 4].map((i) => <span><i class={`sq sh${i}`}></i>{i * 20}{i === 4 ? "+" : ""}</span>)}
          <span class="meta small right">size = growth</span>
        </div>
      </>
    ) as DocumentFragment;
    bindTips(out);
    return out;
  }

  function similar(rows: Term[]) {
    const pool = all.filter((t) => t.entrants > 0).sort((a, b) => b.score - a.score);
    const r = pool.find((t) => t.term === ref.value) ?? pool[0];
    if (!r) return <div class="card"><p class="meta">No term with entrants in this scan.</p></div>;
    if (ref.peek() !== r.term) ref.value = r.term;
    const list = mostSimilar(rows, r);
    return (
      <>
        <div class="fbar">
          <label for="tref">Like</label>
          <select id="tref" translate="no" onChange={(e) => (ref.value = (e.target as HTMLSelectElement).value)}>
            {pool.slice(0, 200).map((t) => <option selected={t.term === r.term}>{t.term}</option>)}
          </select>
          <span class="meta mono right"><Facts>{[`${r.age} d`, `${r.entrants} ${plural(r.entrants, "entrant")}`, `+${fmt(r.pace)}/day`, `score ${r.score}`]}</Facts></span>
        </div>
        <div class="card scroll">
          <table class="terms">
            <thead><tr><th>term</th><th>match</th><th class="n">first entrant</th><th class="n">entrants</th><th class="n">per day</th><th class="n">score</th></tr></thead>
            <tbody>
              {list.map((t) => (
                <tr>
                  <td><div class="tname"><TermLink t={t} /></div><div class="meta small"><StatusChip s={t.status} /></div></td>
                  <td><Meter v={t.match} wide /><b class="mono">{t.match}%</b></td>
                  <td class="n mono">{t.age} d</td><td class="n mono">{t.entrants}</td><td class="n mono up">+{fmt(t.pace)}</td><td class="n mono">{t.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length ? "" : <p class="meta">No other term passes these filters.</p>}
        </div>
      </>
    );
  }

  function compare(rows: Term[]) {
    const sorted = [...rows].sort((a, b) => (b.du ?? 0) - (a.du ?? 0) || b.score - a.score);
    const box = <div class="card" id="tcmp"></div> as HTMLElement, leg = <span class="legend right" id="tleg"></span> as HTMLElement;
    const tbody = <tbody id="ttb"></tbody> as HTMLElement, bar = <div id="ttp"></div> as HTMLElement;
    // the chart follows the ticked terms and the measure; the table stays on its page
    effect(() => {
      const picked = sel.value, m = metric.value, draw = () => drawCompare(box, leg, picked, idx, ds, m, fmt, esc);
      // the chart is as wide as its card: the first time, wait until the card is on the page
      if (box.isConnected) draw(); else queueMicrotask(draw);
    });
    const tick = (t: string, on: boolean) => (sel.value = on ? [...sel.value, t].slice(-3) : sel.value.filter((x) => x !== t));
    const out = (
      <>
        <div class="fbar">
          <label for="tmetric">Measure</label>
          <select id="tmetric" onChange={(e) => (metric.value = (e.target as HTMLSelectElement).value as Metric)}>
            {Object.entries(METRIC).map(([k, [, n]]) => <option value={k} selected={k === metric.peek()}>{n}</option>)}
          </select>
          {leg}
        </div>
        {box}
        <div class="card scroll">
          <table class="terms">
            <thead><tr><th>compare</th><th>term</th><th>status</th><th class="n">users trend</th><th class="n">3-check change</th><th class="n">entrants</th><th class="n">leader users</th><th class="n">first seen</th>{scopeAll ? <th class="n">last checked</th> : null}</tr></thead>
            {tbody}
          </table>
          {bar}
          {sorted.length ? "" : <p class="meta">No term passes these filters.</p>}
        </div>
      </>
    );
    pager(tbody, bar).set(sorted.map((t) => (
      <tr class={() => (sel.value.includes(t.term) ? "sel" : "")}>
        <td><input type="checkbox" aria-label={`compare ${t.term}`} checked={() => sel.value.includes(t.term)} disabled={!idx[t.term]} onChange={(e) => tick(t.term, (e.target as HTMLInputElement).checked)} /></td>
        <td><div class="tname"><TermLink t={t} /></div></td><td><StatusChip s={t.status} /></td>
        <td class="n nw"><Spark t={t} idx={idx} ds={ds} /></td>
        <DuCell t={t} />
        <td class="n mono">{t.entrants}</td><td class="n mono">{fmt(t.leaderUsers)}</td><td class="n mono nw">{t.first ?? ""}</td>
        {scopeAll ? <td class="n mono nw">{seenText(t)}</td> : null}
      </tr>
    )));
    return out;
  }

  const VIEW: Record<View, (rows: Term[]) => Child> = { table, map, lanes, themes, similar, compare };

  // ------------------------------------------------------------ the address

  effect(() => {
    const p = toQuery(f.value);
    if (view.value !== "table") p.set("view", view.value);
    if (view.value === "similar" && ref.value) p.set("ref", ref.value);
    if (view.value === "compare") { sel.value.forEach((t) => p.append("t", t)); if (metric.value !== "u") p.set("m", metric.value); }
    if (scopeAll) p.set("scope", "all");
    else if (day !== latest) p.set("day", day);
    const qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  });

  // ------------------------------------------------------------ the page

  const reopen = (p: URLSearchParams) => {
    history.replaceState(null, "", "/terms" + (p.toString() ? "?" + p.toString() : ""));
    termsPage();
  };
  const scope = (to: "day" | "all") => {
    const p = new URLSearchParams(location.search);
    if (to === "all") { p.set("scope", "all"); p.delete("day"); } else p.delete("scope");
    reopen(p);
  };
  const toggle = (s: Status) => set({ status: f.value.status.includes(s) ? f.value.status.filter((x) => x !== s) : [...f.value.status, s] });
  const dayHost = <span id="tday" hidden={scopeAll}></span> as HTMLElement;
  // Every control has a fixed place: nothing is added to or removed from the bars while filtering, so they never reflow.
  show(
    <div class="phead">
      <h1>
        Terms
        <Help>Every term of one scan, or with <b>All terms</b> every term checked in the last 30 days as of its latest check. <b>Score</b> (0–100) is higher when a term is newer and its leader grows faster. Hover a status to see its rule. A box drawn on the map also filters the other views. <b>More like this</b> compares terms as they are today.</Help>
      </h1>
      <span class="right tscope">
        <span class="seg" role="group" aria-label="Which terms">
          <button type="button" aria-pressed={String(!scopeAll)} onClick={() => scope("day")}>One scan</button>
          <button type="button" aria-pressed={String(scopeAll)} title="Every term checked in the last 30 days, as of the latest scan that checked it" onClick={() => scope("all")}>All terms</button>
        </span>
        {dayHost}
      </span>
    </div>,
    <div class="seg tabs" role="group" aria-label="View">
      {VIEWS.map(([k, n, tip]) => <button type="button" title={tip} aria-pressed={() => String(view.value === k)} onClick={() => (view.value = k)}>{n}</button>)}
    </div>,
    <div class="fbar rows">
      <div class="frow">
        <span class="lab">Status</span>
        <span class="fgroup">
          {STATUSES.map((s) => (
            <button type="button" class={`pill st ${cls(s)}`} title={LANE_RULE[s]} aria-pressed={() => String(f.value.status.includes(s))} onClick={() => toggle(s)}>
              <i></i>{s}<b>{() => base.value.filter((t) => t.status === s && inBrush(t, f.value.brush)).length}</b>
            </button>
          ))}
        </span>
        <input type="search" id="tq" class="right" placeholder="Search terms" aria-label="Search terms" value={() => f.value.q} onInput={(e) => set({ q: (e.target as HTMLInputElement).value })} />
      </div>
      <div class="frow">
        <span class="lab">Score</span>
        <span class="fgroup">{[0, 20, 40, 60].map((m) => <button type="button" class="pill" aria-pressed={() => String(f.value.min === m)} onClick={() => set({ min: m })}>{m ? "≥ " + m : "Any"}</button>)}</span>
        <span class="lab" id="tthl">Theme</span>
        <select id="ttheme" aria-labelledby="tthl" value={() => f.value.theme} onChange={(e) => set({ theme: (e.target as HTMLSelectElement).value })}>
          <option value="">Any</option>
          {themeNames.map((n) => <option value={n}>{n}</option>)}
        </select>
        <button type="button" id="xbrush" class={() => ({ pill: true, on: !!f.value.brush })} aria-pressed={() => String(!!f.value.brush)}
          title={() => (f.value.brush ? `Clear: ${brushText(f.value.brush)}` : "Open the map and drag a box to select terms")}
          onClick={() => (f.value.brush ? set({ brush: null }) : (view.value = "map"))}>
          Map selection<span class="x"><Html html={ic("close")} /></span>
        </button>
        <span class="right">
          <span class="meta mono" id="tcount" aria-live="polite">{() => `${rows.value.length} of ${all.length} terms`}</span>
          <button type="button" id="treset" onClick={() => (f.value = noFilters())}>Reset</button>
        </span>
      </div>
    </div>,
    <div id="tview">
      {() => {
        // Compare opens with the two best terms ticked when none are
        if (view.value === "compare" && !sel.peek().length) sel.value = rows.value.slice(0, 2).map((t) => t.term).filter((t) => idx[t]);
        return VIEW[view.value](rows.value);
      }}
    </div>,
  );
  if (!scopeAll) dayPicker(dayHost, { days: ds, info: days, value: day, steps: true, align: "end", label: "Scan", onPick: (d) => {
    const p = new URLSearchParams(location.search);
    p.set("day", d);
    reopen(p);
  } });
}
