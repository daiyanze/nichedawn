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
import { facts, help, plural } from "../components/ui";
import { pager } from "../components/pager";
import { dayPicker } from "../components/datepick";
import { drawCompare, METRIC, type Metric } from "../components/compare";
import { change, spark } from "../components/termchart";
import { app, bindTips, esc, fmt, load, request, title } from "../lib/site";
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

export default async function termsPage() {
  const days = await load<Record<string, DayMeta>>("/data/index/days.json");
  const ds = Object.keys(days).sort();
  if (!ds.length) return void (app.innerHTML = "<h1>Terms</h1><p class='meta'>No finished scan yet.</p>");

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

  let f: Filters = fromQuery(params);
  let view: View = VIEWS.some((v) => v[0] === params.get("view")) ? (params.get("view") as View) : "table";
  let ref = params.get("ref") ?? "";
  let sortKey: keyof Term = "score", dir = -1;
  let metric: Metric = params.get("m") === "n" || params.get("m") === "lu" ? (params.get("m") as Metric) : "u";
  let sel = params.getAll("t").filter((t) => idx[t]).slice(0, 3);

  title("Terms");
  const themeNames = [...new Set(all.map((t) => t.theme))].sort((x, y) => Number(x === "Other") - Number(y === "Other") || x.localeCompare(y));
  // Every control has a fixed place: nothing is added to or removed from the bars while filtering, so they never reflow.
  app.innerHTML = `<div class="phead"><h1>Terms${help("Every term of one scan, or with <b>All terms</b> every term checked in the last 30 days as of its latest check. <b>Score</b> (0–100) is higher when a term is newer and its leader grows faster. Hover a status to see its rule. A box drawn on the map also filters the other views. <b>More like this</b> compares terms as they are today.")}</h1>
<span class="right tscope"><span class="seg" role="group" aria-label="Which terms"><button type="button" data-scope="day" aria-pressed="${!scopeAll}">One scan</button><button type="button" data-scope="all" aria-pressed="${scopeAll}" title="Every term checked in the last 30 days, as of the latest scan that checked it">All terms</button></span><span id="tday"${scopeAll ? " hidden" : ""}></span></span></div>
<div class="seg tabs" role="group" aria-label="View">${VIEWS.map(([k, n, tip]) => `<button type="button" data-view="${k}" title="${tip}">${n}</button>`).join("")}</div>
<div class="fbar rows">
<div class="frow"><span class="lab">Status</span><span class="fgroup">${STATUSES.map((s) => `<button type="button" class="pill st ${cls(s)}" data-status="${s}" title="${LANE_RULE[s]}"><i></i>${s}<b></b></button>`).join("")}</span>
<input type="search" id="tq" class="right" placeholder="Search terms" aria-label="Search terms"></div>
<div class="frow"><span class="lab">Score</span><span class="fgroup">${[0, 20, 40, 60].map((m) => `<button type="button" class="pill" data-min="${m}">${m ? "≥ " + m : "Any"}</button>`).join("")}</span>
<span class="lab" id="tthl">Theme</span><select id="ttheme" aria-labelledby="tthl"><option value="">Any</option>${themeNames.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("")}</select>
<button type="button" class="pill" id="xbrush">Map selection<span class="x">${ic("close")}</span></button>
<span class="right"><span class="meta mono" id="tcount" aria-live="polite"></span><button type="button" id="treset">Reset</button></span></div></div>
<div id="tview"></div>`;

  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const body = $("tview");
  ($("tq") as HTMLInputElement).value = f.q;

  const termLink = (t: Term) => `<a href="/term?t=${encodeURIComponent(t.term)}">${esc(t.term)}</a>`;
  const chip = (s: Status) => `<span class="chipst ${cls(s)}" title="${LANE_RULE[s]}"><i></i>${s}</span>`;
  const meter = (v: number) => `<span class="meter"><i style="width:${v}%"></i></span>`;
  const duCell = (t: Term) => `<td class="n mono${(t.du ?? 0) > 0 ? " up" : ""}">${t.du ? (t.du > 0 ? "+" : "") + fmt(t.du) : "–"}</td>`;
  const seenText = (t: Term) => (t.seen === latest ? "latest" : t.seen ?? "");

  // ------------------------------------------------------------ views

  function table(rows: Term[]) {
    const cols: [keyof Term, string, boolean][] = [["term", "term", false], ["status", "status", false], ["score", "score", true], ["users", "users trend", true], ["du", "3-check change", true],
      ["age", "first entrant", true], ["entrants", "entrants", true], ["leaderUsers", "leader users", true], ["pace", "per day", true], ...(scopeAll ? [["seen", "last checked", true] as [keyof Term, string, boolean]] : [])];
    const sorted = [...rows].sort((a, b) => { const A = a[sortKey]!, B = b[sortKey]!; return (A < B ? -1 : A > B ? 1 : 0) * dir || b.score - a.score; });
    body.innerHTML = `<div class="card scroll"><table class="terms"><thead><tr>${cols.map(([k, n, numeric]) =>
      `<th class="sort${numeric ? " n" : ""}" data-k="${k}" aria-sort="${sortKey === k ? (dir > 0 ? "ascending" : "descending") : "none"}">${n}</th>`).join("")}</tr></thead><tbody id="ttb"></tbody></table><div id="ttp"></div>
${sorted.length ? "" : "<p class='meta'>No term passes these filters.</p>"}</div>`;
    pager($("ttb"), $("ttp")).set(sorted.map((t) => `<tr title="${esc(plain(t).now)} ${esc(plain(t).window)}"><td><div class="tname">${termLink(t)}${t.moved ? `<span class="moved">${esc(t.moved)}</span>` : ""}</div><div class="meta small">${esc(t.leader)}</div>${t.tags.length ? `<div class="meta small">${facts(t.tags.map((g) => esc(tagLabel(g))))}</div>` : ""}</td>
<td>${chip(t.status)}</td><td class="n" title="${partsText(t)}">${meter(t.score)}<b class="mono">${t.score}</b></td><td class="n nw"><span class="sparkn">${spark(idx[t.term], ds)}<span class="mono">${fmt(t.users)}</span></span></td>${duCell(t)}<td class="n mono">${t.entrants ? t.age + " d" : "–"}</td><td class="n mono">${t.entrants}</td>
<td class="n mono">${fmt(t.leaderUsers)}</td><td class="n mono up">${t.pace ? "+" + fmt(t.pace) : "–"}</td>${scopeAll ? `<td class="n mono nw">${seenText(t)}</td>` : ""}</tr>`));
    body.querySelectorAll<HTMLElement>("th.sort").forEach((th) => (th.onclick = () => {
      const k = th.dataset.k as keyof Term;
      dir = sortKey === k ? -dir : k === "term" || k === "status" ? 1 : -1;
      sortKey = k;
      table(rows);
    }));
  }

  function map(rows: Term[]) {
    const dots = applyBase(all, f).filter((t) => t.entrants > 0);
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
    const b0 = f.brush ? box(f.brush) : null;
    s += `<rect id="brush" class="brush" rx="6" x="${b0?.x ?? 0}" y="${b0?.y ?? 0}" width="${b0?.w ?? 0}" height="${b0?.h ?? 0}"${b0 ? "" : ' visibility="hidden"'}/>`;
    for (const t of [...dots].sort((a, b) => Number(inBrush(a, f.brush)) - Number(inBrush(b, f.brush)))) {
      const on = inBrush(t, f.brush);
      s += `<circle class="mdot ${on ? cls(t.status) : "off"}" cx="${x(t.age).toFixed(1)}" cy="${y(t.pace).toFixed(1)}" r="${(4 + Math.min(t.entrants, 12) * 0.8).toFixed(1)}" data-v="${esc(t.term)}" data-l="${t.status}, score ${t.score}, ${t.age} d, +${fmt(t.pace)}/day, ${t.entrants} ${plural(t.entrants, "entrant")}"/>`;
    }
    rows.filter((t) => t.entrants > 0).slice(0, 4).forEach((t, i) => {
      const right = x(t.age) > W * 0.7;
      s += `<text class="lbl" pointer-events="none" x="${x(t.age) + (right ? -10 : 10)}" y="${y(t.pace) + (i % 2 ? 18 : -9)}" text-anchor="${right ? "end" : "start"}">${esc(t.term.slice(0, 28))}</text>`;
    });
    s += "</svg>";
    body.innerHTML = `<div class="split"><div class="grow"><div class="card">${s}</div>
<div class="fbar"><button type="button" id="sweet" class="primary">Sweet spot</button><button type="button" id="unbrush">Clear selection</button>
<span class="meta small right">${f.brush ? esc(brushText(f.brush)) : "Drag to select"}</span></div></div>
<div class="card side"><div class="sidehead"><span class="lab">${f.brush ? "In your selection" : "All matching terms"}</span><b class="mono">${rows.length}</b></div>
${rows.slice(0, 12).map((t) => `<div class="srow"><div><div class="tname">${termLink(t)}</div><div class="meta small">${facts([chip(t.status), ...(t.entrants ? [`${t.age} d`, `+${fmt(t.pace)}/day`] : ["no entrants"])])}</div></div><b class="mono">${t.score}</b></div>`).join("")}
${rows.length > 12 ? `<p class="meta small">and ${rows.length - 12} more in the table view.</p>` : ""}${rows.length ? "" : "<p class='meta'>Nothing here.</p>"}</div></div>`;
    bindTips(body);
    $("sweet").onclick = () => { f.brush = { ...SWEET_SPOT }; draw(); };
    $("unbrush").onclick = () => { f.brush = null; draw(); };

    const svg = body.querySelector<SVGSVGElement>("#mapsvg")!, rect = svg.querySelector<SVGRectElement>("#brush")!;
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
      if (Math.abs(p.px - s0.px) < 6 && Math.abs(p.py - s0.py) < 6) f.brush = null;
      else f.brush = { ageMin: ageAt(Math.max(s0.px, p.px)), ageMax: ageAt(Math.min(s0.px, p.px)), paceMin: paceAt(Math.max(s0.py, p.py)), paceMax: paceAt(Math.min(s0.py, p.py)) };
      draw();
    });
  }

  function lanes(rows: Term[]) {
    const shown = STATUSES.filter((s) => f.status.includes(s));
    body.innerHTML = `<div class="lanes">${shown.map((s) => {
      const cards = rows.filter((t) => t.status === s).sort((a, b) => Number(!!b.moved) - Number(!!a.moved) || b.score - a.score);
      return `<section class="lane"><h2 class="${cls(s)}" title="${LANE_RULE[s]}"><i></i>${s}<span class="mono meta">${cards.length}</span></h2>
${cards.slice(0, 8).map((t) => `<div class="lcard">${t.moved ? `<span class="moved" title="Changed since the previous scan">${esc(t.moved)}</span>` : ""}<div class="lrow"><span class="tname">${termLink(t)}</span><b class="mono">${t.score}</b></div>
<div class="meta small">${t.entrants ? facts([`${t.age} d`, `${t.entrants} ${plural(t.entrants, "entrant")}`, `+${fmt(t.pace)}/day`]) : "no entrants"}</div></div>`).join("")}
${cards.length > 8 ? `<button type="button" class="linkbtn" data-only="${s}">Show all ${cards.length}</button>` : ""}${cards.length ? "" : "<p class='meta small'>–</p>"}</section>`;
    }).join("") || "<p class='meta'>Switch at least one status on.</p>"}</div>`;
    body.querySelectorAll<HTMLElement>("[data-only]").forEach((b) => (b.onclick = () => { f.status = [b.dataset.only as Status]; view = "table"; draw(); }));
  }

  function themes(rows: Term[]) {
    const groups = new Map<string, Term[]>();
    for (const t of rows) groups.set(t.theme, [...(groups.get(t.theme) ?? []), t]);
    const order = [...groups.entries()].sort((a, b) => Number(a[0] === "Other") - Number(b[0] === "Other") || Math.max(...b[1].map((t) => t.score)) - Math.max(...a[1].map((t) => t.score)));
    const shade = (v: number) => (v >= 80 ? 4 : v >= 60 ? 3 : v >= 40 ? 2 : v >= 20 ? 1 : 0);
    body.innerHTML = `<div class="card tmap">${order.map(([name, ts]) => {
      const w = Math.min(6, Math.max(2, ts.length));
      return `<section style="flex:${w} 1 ${w * 90}px"><button type="button" class="thead2" data-theme="${esc(name)}"><span>${esc(name)}</span><span class="mono meta">${ts.length}</span></button><div class="tiles2">
${[...ts].sort((a, b) => b.pace - a.pace || b.score - a.score).slice(0, 14).map((t) => { const g = 1 + Math.round(Math.log10(t.pace + 1) * 2);
        return `<a class="tile2 sh${shade(t.score)}" style="flex:${g} 1 ${70 + g * 16}px" href="/term?t=${encodeURIComponent(t.term)}" data-v="${esc(t.term)}" data-l="${t.status}, score ${t.score}, +${fmt(t.pace)}/day"><span translate="no">${esc(t.term)}</span><b class="mono">${t.score}</b></a>`; }).join("")}
${ts.length > 14 ? `<span class="meta small">+${ts.length - 14} more</span>` : ""}</div></section>`;
    }).join("") || "<p class='meta'>No term passes these filters.</p>"}</div>
<div class="legend"><span class="lab">Score</span>${[0, 1, 2, 3, 4].map((i) => `<span><i class="sq sh${i}"></i>${i * 20}${i === 4 ? "+" : ""}</span>`).join("")}
<span class="meta small right">size = growth</span></div>`;
    bindTips(body);
    body.querySelectorAll<HTMLElement>("[data-theme]").forEach((b) => (b.onclick = () => { f.theme = f.theme === b.dataset.theme ? "" : b.dataset.theme!; draw(); }));
  }

  function similar(rows: Term[]) {
    const pool = all.filter((t) => t.entrants > 0).sort((a, b) => b.score - a.score);
    const r = pool.find((t) => t.term === ref) ?? pool[0];
    if (!r) return void (body.innerHTML = "<div class='card'><p class='meta'>No term with entrants in this scan.</p></div>");
    ref = r.term;
    const list = mostSimilar(rows, r);
    body.innerHTML = `<div class="fbar"><label for="tref">Like</label><select id="tref" translate="no">${pool.slice(0, 200).map((t) => `<option${t.term === r.term ? " selected" : ""}>${esc(t.term)}</option>`).join("")}</select>
<span class="meta mono right">${facts([`${r.age} d`, `${r.entrants} ${plural(r.entrants, "entrant")}`, `+${fmt(r.pace)}/day`, `score ${r.score}`])}</span></div>
<div class="card scroll"><table class="terms"><thead><tr><th>term</th><th>match</th><th class="n">first entrant</th><th class="n">entrants</th><th class="n">per day</th><th class="n">score</th></tr></thead><tbody>
${list.map((t) => `<tr><td><div class="tname">${termLink(t)}</div><div class="meta small">${chip(t.status)}</div></td><td><span class="meter wide dark"><i style="width:${t.match}%"></i></span><b class="mono">${t.match}%</b></td>
<td class="n mono">${t.age} d</td><td class="n mono">${t.entrants}</td><td class="n mono up">+${fmt(t.pace)}</td><td class="n mono">${t.score}</td></tr>`).join("")}</tbody></table>
${list.length ? "" : "<p class='meta'>No other term passes these filters.</p>"}</div>`;
    ($("tref") as HTMLSelectElement).onchange = (e) => { ref = (e.target as HTMLSelectElement).value; draw(); };
  }

  function compare(rows: Term[]) {
    const sorted = [...rows].sort((a, b) => (b.du ?? 0) - (a.du ?? 0) || b.score - a.score);
    body.innerHTML = `<div class="fbar"><label for="tmetric">Measure</label><select id="tmetric">${Object.entries(METRIC).map(([k, [, n]]) => `<option value="${k}"${k === metric ? " selected" : ""}>${n}</option>`).join("")}</select><span class="legend right" id="tleg"></span></div>
<div class="card" id="tcmp"></div>
<div class="card scroll"><table class="terms"><thead><tr><th>compare</th><th>term</th><th>status</th><th class="n">users trend</th><th class="n">3-check change</th><th class="n">entrants</th><th class="n">leader users</th><th class="n">first seen</th>${scopeAll ? "<th class='n'>last checked</th>" : ""}</tr></thead><tbody id="ttb"></tbody></table><div id="ttp"></div>
${sorted.length ? "" : "<p class='meta'>No term passes these filters.</p>"}</div>`;
    const chart = () => drawCompare($("tcmp"), $("tleg"), sel, idx, ds, metric, fmt, esc);
    const pages = pager($("ttb"), $("ttp"), () => $("ttb").querySelectorAll<HTMLInputElement>("input[data-t]").forEach((cb) => (cb.onchange = () => {
      const t = cb.dataset.t!;
      sel = cb.checked ? [...sel, t].slice(-3) : sel.filter((x) => x !== t);
      fill(true);
      chart();
      writeUrl();
    })));
    const fill = (keep = false) => pages.set(sorted.map((t) => `<tr class="${sel.includes(t.term) ? "sel" : ""}"><td><input type="checkbox" data-t="${esc(t.term)}" aria-label="compare ${esc(t.term)}"${sel.includes(t.term) ? " checked" : ""}${idx[t.term] ? "" : " disabled"}></td>
<td><div class="tname">${termLink(t)}</div></td><td>${chip(t.status)}</td><td class="n nw"><span class="sparkn">${spark(idx[t.term], ds)}<span class="mono">${fmt(t.users)}</span></span></td>${duCell(t)}<td class="n mono">${t.entrants}</td><td class="n mono">${fmt(t.leaderUsers)}</td><td class="n mono nw">${t.first ?? ""}</td>${scopeAll ? `<td class="n mono nw">${seenText(t)}</td>` : ""}</tr>`), keep);
    $<HTMLSelectElement>("tmetric").onchange = (e) => { metric = (e.target as HTMLSelectElement).value as Metric; chart(); writeUrl(); };
    fill();
    chart();
  }

  // ------------------------------------------------------------ state

  function writeUrl() {
    const p = toQuery(f);
    if (view !== "table") p.set("view", view);
    if (view === "similar" && ref) p.set("ref", ref);
    if (view === "compare") { sel.forEach((t) => p.append("t", t)); if (metric !== "u") p.set("m", metric); }
    if (scopeAll) p.set("scope", "all");
    else if (day !== latest) p.set("day", day);
    const qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  }

  function draw() {
    const rows = apply(all, f).sort((a, b) => b.score - a.score);
    const base = applyBase(all, { ...f, status: [...STATUSES] });
    app.querySelectorAll<HTMLElement>("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    app.querySelectorAll<HTMLElement>("[data-status]").forEach((b) => {
      b.setAttribute("aria-pressed", String(f.status.includes(b.dataset.status as Status)));
      b.querySelector("b")!.textContent = String(base.filter((t) => t.status === b.dataset.status && inBrush(t, f.brush)).length);
    });
    app.querySelectorAll<HTMLElement>("[data-min]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.min) === f.min)));
    $("tcount").textContent = `${rows.length} of ${all.length} terms`;
    const th = $<HTMLSelectElement>("ttheme");
    // A theme from a link that this scan does not have still shows as the choice.
    if (f.theme && ![...th.options].some((o) => o.value === f.theme)) th.add(new Option(f.theme));
    th.value = f.theme;
    const xb = $("xbrush");
    xb.classList.toggle("on", !!f.brush);
    xb.setAttribute("aria-pressed", String(!!f.brush));
    xb.title = f.brush ? `Clear: ${brushText(f.brush)}` : "Open the map and drag a box to select terms";

    if (view === "compare" && !sel.length) sel = rows.slice(0, 2).map((t) => t.term).filter((t) => idx[t]);
    writeUrl();

    ({ table, map, lanes, themes, similar, compare })[view](rows);
  }

  app.querySelectorAll<HTMLElement>("[data-view]").forEach((b) => (b.onclick = () => { view = b.dataset.view as View; draw(); }));
  app.querySelectorAll<HTMLElement>("[data-status]").forEach((b) => (b.onclick = () => {
    const s = b.dataset.status as Status;
    f.status = f.status.includes(s) ? f.status.filter((x) => x !== s) : [...f.status, s];
    draw();
  }));
  app.querySelectorAll<HTMLElement>("[data-min]").forEach((b) => (b.onclick = () => { f.min = Number(b.dataset.min); draw(); }));
  $("tq").addEventListener("input", (e) => { f.q = (e.target as HTMLInputElement).value; draw(); });
  $<HTMLSelectElement>("ttheme").onchange = (e) => { f.theme = (e.target as HTMLSelectElement).value; draw(); };
  $("xbrush").onclick = () => { if (f.brush) f.brush = null; else view = "map"; draw(); };
  $("treset").onclick = () => { f = noFilters(); ($("tq") as HTMLInputElement).value = ""; draw(); };
  app.querySelectorAll<HTMLElement>("[data-scope]").forEach((b) => (b.onclick = () => {
    const p = new URLSearchParams(location.search);
    if (b.dataset.scope === "all") { p.set("scope", "all"); p.delete("day"); } else p.delete("scope");
    history.replaceState(null, "", "/terms" + (p.toString() ? "?" + p.toString() : ""));
    termsPage();
  }));
  if (!scopeAll) dayPicker($("tday"), { days: ds, info: days, value: day, steps: true, align: "end", label: "Scan", onPick: (d) => {
    const p = new URLSearchParams(location.search);
    p.set("day", d);
    history.replaceState(null, "", "/terms?" + p.toString());
    termsPage();
  } });
  draw();
}
