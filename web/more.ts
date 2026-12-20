/** Publishers (/devs, /dev?id=), the week in one page (/week) and the track record (/record). */
import type { Alert } from "../src/alerts";
import type { Dev } from "../src/devs";
import type { ItemHit } from "../src/items";
import type { Checkpoint, Payoff, TrackRecord } from "../src/record";
import type { Replay } from "../src/replay";
import type { Weekly } from "../src/weekly";
import { dataTable, localRows, type Col } from "./datatable";
import { ALERT_CHIP } from "./extras";
import { chip, help, icon, plural, VERDICT_LABEL } from "./ui";
import { app, esc, fmt, load, q, title } from "./site";

const iso = (t: number | null) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : "");
const devs = () => load<Dev[]>("/data/devs.json").catch(() => [] as Dev[]);
const NOTE = "Publishers that launched something in the last 30 days, counted over the whole store.";

export async function devsPage() {
  const all = await devs();
  title("Publishers");
  // the old address for bulk launchers only
  if (new URLSearchParams(location.search).get("bulk") === "1") history.replaceState(history.state, "", "/devs?f.bulk=yes");
  app.innerHTML = `<h1>Publishers${help(`${NOTE} Only publishers with two or more extensions are listed. Bulk launches: five or more launches in 30 days with almost no users, usually generated listings. Click a column to sort by it; the boxes under the heads filter the rows.`)}</h1>
<div class="fbar"><span class="meta" id="dn">${fmt(all.length)} publishers, ${fmt(all.filter((d) => d.bulk).length)} launching in bulk</span></div><div id="dt"></div>`;
  if (!all.length) return void (document.getElementById("dt")!.innerHTML = "<p class='meta'>None yet: publishers are recorded from the first scan after this page was added.</p>");
  // lists built before the whole store was counted carry no n or most
  const most = (d: Dev) => d.most ?? Math.max(...d.items.map((i) => i.users));
  const count = (d: Dev) => d.n ?? d.items.length;
  const newest = (d: Dev) => d.items.slice(0, 3).map((i) => i.name.slice(0, 40)).join(", ");
  const cols: Col<Dev>[] = [
    { key: "name", label: "publisher", type: "text", value: (d) => d.name || d.id, cell: (d) => `<a class="t" href="/dev?id=${q(d.id)}">${esc(d.name || d.id)}</a>` },
    { key: "bulk", label: "", type: "cat", value: (d) => (d.bulk ? "yes" : null), choice: () => "Bulk launches", cell: (d) => (d.bulk ? chip("s-suspected-spam", "Bulk launches") : "") },
    { key: "recent", label: "launched in 30 days", type: "num", num: true, value: (d) => d.recent, cell: (d) => String(d.recent) },
    { key: "items", label: "in the store", type: "num", num: true, value: count, cell: (d) => fmt(count(d)) },
    { key: "users", label: "most users", type: "num", num: true, value: most, cell: (d) => fmt(most(d)) },
    { key: "newest", label: "newest", type: "text", sort: false, value: newest, cell: (d) => esc(newest(d)) },
  ];
  const shown = document.getElementById("dn")!, line = shown.textContent!, at = new Map(all.map((d, i) => [d, i]));
  dataTable<Dev>(document.getElementById("dt")!, {
    cols, order: "recent", dir: "desc", empty: "No publisher passes these filters.",
    // the order the build wrote: most launches in 30 days, then most in the store
    load: localRows(all, cols, (a, b) => at.get(a)! - at.get(b)!),
    loaded: (p, filtered) => (shown.textContent = filtered ? `${fmt(p.matched)} of ${fmt(all.length)} match` : line),
  });
}

/** Every extension of one publisher, from the database; the list's newest ten when the database cannot answer. */
async function devItems(id: string, d: Dev | undefined): Promise<{ items: Dev["items"]; all: boolean }> {
  try {
    const r = await fetch(`/api/dev?id=${q(id)}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { items } = (await r.json()) as { items: ItemHit[] };
    return { items: items.map((x) => ({ id: x.id, name: x.name, users: x.users ?? 0, created: x.created ? Date.parse(x.created + "T00:00:00Z") / 1000 : null })), all: true };
  } catch {
    return { items: d?.items ?? [], all: false };
  }
}

export async function devPage() {
  const id = new URLSearchParams(location.search).get("id") ?? "";
  const d = (await devs()).find((x) => x.id === id);
  const { items, all } = await devItems(id, d);
  title(d?.name || "Publisher");
  if (!items.length) return void (app.innerHTML = `<h1>Publisher</h1><p class="meta">No extension of this publisher is known. <a href="/devs">All publishers</a></p>`);
  const n = all ? items.length : d?.n ?? items.length;
  const recent = d?.recent ?? items.filter((i) => i.created && Date.now() / 1000 - i.created <= 30 * 86400).length;
  const rows = items.map((i) => `<tr><td>${icon(i.id)}<a href="/item?id=${i.id}">${esc(i.name)}</a></td><td class="n">${fmt(i.users)}</td><td class="mono">${iso(i.created)}</td></tr>`);
  app.innerHTML = `<h1>${esc(d?.name || id)} ${d?.bulk ? chip("s-suspected-spam", "Bulk launches") : ""}</h1>
<p class="sub">${fmt(n)} ${plural(n, "extension")} in the store, ${recent} launched in the last 30 days.${all ? "" : ` The newest ${fmt(items.length)} are shown: the database did not answer.`} <a href="/devs">All publishers</a></p>
<div class="card scroll"><table><thead><tr><th>extension</th><th class="n">users</th><th>launched</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

const KIND = ALERT_CHIP;

export async function weekPage() {
  const w = await load<Weekly | null>("/data/weekly.json").catch(() => null);
  title("This week");
  if (!w) return void (app.innerHTML = "<h1>This week</h1><p class='meta'>No finished scan yet.</p>");
  const term = (t: string) => `<a class="t" href="/term?t=${q(t)}">${esc(t)}</a>`;
  const table = (head: string, rows: string[], none: string) => (rows.length ? `<div class="card scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>` : `<div class="card"><p class="meta">${none}</p></div>`);
  app.innerHTML = `<h1>This week</h1>
<p class="sub">${w.from} to ${w.to}, from ${w.days} ${plural(w.days, "scan")}</p>
<div class="tiles">${([[fmt(w.new_extensions), "new extensions"], [fmt(w.delisted), "left the store"], [w.terms.length, "terms to build now or watch"], [w.openings.length, "openings"]] as [string | number, string][])
    .map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("")}</div>
<h2>New terms</h2>
${table("<th>day</th><th>verdict</th><th>term</th><th class='n'>score</th><th>why</th>", w.terms.map((a) => `<tr><td class="mono">${a.day}</td><td>${chip(...KIND[a.kind])}</td><td>${term(a.term)}</td><td class="n">${a.score ?? ""}</td><td>${esc(a.text)}</td></tr>`), "No new term to build now or watch this week.")}
<h2>Heating up</h2>

${table("<th>term</th><th class='n'>leader users, start</th><th class='n'>now</th><th class='n'>gain</th><th class='n'>days checked</th>", w.heating.map((h) => `<tr><td>${term(h.term)}</td><td class="n">${fmt(h.from)}</td><td class="n">${fmt(h.to)}</td><td class="n">+${fmt(h.gain)}</td><td class="n">${h.days}</td></tr>`), "No leader gained users this week.")}
<h2>Openings</h2>
${table("<th>day</th><th>signal</th><th>term</th><th>what happened</th>", w.openings.map((a) => `<tr><td class="mono">${a.day}</td><td>${chip(...KIND[a.kind])}</td><td>${a.term ? term(a.term) : ""}</td><td>${esc(a.text)}</td></tr>`), "No opening this week.")}`;
}

const pct = (k: number, n: number) => (n ? `${(Math.round((1000 * k) / n) / 10).toLocaleString("en-US")}%` : "");
const band = (b: Payoff["bands"][number]) => (b.to === null ? `${b.from}+ days` : b.from === b.to ? `day ${b.from}` : `day ${b.from} to ${b.to}`);
const bandsTable = (p: Payoff) => `<table><thead><tr><th>launched after the first entrant</th><th class="n">extensions</th><th class="n">median users</th><th class="n">median users per day</th><th class="n">reached 1,000</th></tr></thead>
<tbody>${p.bands.map((b) => `<tr><td>${band(b)}</td><td class="n">${fmt(b.n)}</td><td class="n">${b.n ? fmt(b.median_users) : ""}</td><td class="n">${b.n ? b.median_pace : ""}</td><td class="n">${b.n ? pct(b.k1, b.n) : ""}</td></tr>`).join("")}</tbody></table>`;

/** /record: what became of every term the scan flagged, and what launching late costs. Nothing on it is picked by hand. */
export async function recordPage() {
  const [r, p] = await Promise.all([
    load<TrackRecord | null>("/data/record.json").catch(() => null),
    load<Payoff | null>("/data/index/payoff.json").catch(() => null),
  ]);
  title("Track record");
  const head = `<h1>Track record${help("A term is listed from the first day the scan called it Build now or Watch and is read again 7, 30 and 90 days later, whether it grew or not. The count is the users of its biggest new extension.")}</h1>
`;
  const see = `<p class="meta">Calls made by the daily scan and read again later. For the past year before the scan began, see the <a href="/replay">Replay</a>.</p>`;
  const from = p?.from
    ? `From ${fmt(p.waves)} ${plural(p.waves, "wave")} of the past year in the <a href="/replay">Replay</a>, with today’s user counts. Extensions younger than 30 days are left out.`
    : `From ${fmt(p?.waves ?? 0)} ${plural(p?.waves ?? 0, "wave")} in the scan of ${p?.day}: terms with two or more new extensions and no 10,000+ one. Extensions younger than a week are left out.`;
  const pay = p && p.bands.some((b) => b.n) ? `<h2>What launching late costs</h2>
<div class="card scroll">${bandsTable(p)}
<p class="meta">${from}</p></div>` : "";
  if (!r) return void (app.innerHTML = `${head}${see}${pay}<div class="card"><p>No term has been flagged yet.</p></div>`);
  const cell = (c: Checkpoint, k: "k1" | "k10") => (c.measured ? `${c[k]} of ${c.measured}` : "");
  const line = (v: "GO" | "WATCH") => r.checkpoints[v].map((c) => `<tr><td>${chip(v === "GO" ? "v-go" : "v-watch", VERDICT_LABEL[v])}</td><td class="n">${c.days} days</td><td class="n">${c.due ? `${c.measured} of ${c.due}` : ""}</td>
<td class="n">${cell(c, "k1")}</td><td class="n">${cell(c, "k10")}</td><td class="n">${c.measured ? fmt(c.median) : ""}</td></tr>`).join("");
  const any = [...r.checkpoints.GO, ...r.checkpoints.WATCH].some((c) => c.measured);
  const at = (o: TrackRecord["rows"][number], h: number) => (o.at[h] === undefined ? "" : fmt(o.at[h]));
  app.innerHTML = `${head}
<div class="tiles">${([[fmt(r.flagged), "terms flagged"], [r.from, "first flag"], [fmt(r.rows.filter((o) => o.now >= 1000 && o.users < 1000).length), "grew past 1,000 users since"], [fmt(r.rows.filter((o) => o.taken).length), "now taken (10,000+)"]] as [string, string][])
    .map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("")}</div>
${see}
<h2>After 7, 30 and 90 days</h2>
<div class="card scroll"><table><thead><tr><th>flagged as</th><th class="n">after</th><th class="n">read again</th><th class="n">leader at 1,000+</th><th class="n">leader at 10,000+</th><th class="n">median leader users</th></tr></thead><tbody>${line("GO")}${line("WATCH")}</tbody></table>
${any ? "" : `<p class="meta">The first flags are from ${r.from}; the 7-day readings start a week after that.</p>`}</div>
${pay}
<h2>Every flagged term</h2>
<div class="card scroll"><table><thead><tr><th>flagged</th><th>as</th><th>term</th><th class="n">leader users then</th><th class="n">after 7 days</th><th class="n">30</th><th class="n">90</th><th class="n">latest</th></tr></thead>
<tbody>${r.rows.slice(0, 500).map((o) => `<tr><td class="mono">${o.day}</td><td>${chip(o.verdict === "GO" ? "v-go" : "v-watch", VERDICT_LABEL[o.verdict] ?? o.verdict)}</td><td><a class="t" href="/term?t=${q(o.term)}">${esc(o.term)}</a></td>
<td class="n">${fmt(o.users)}</td><td class="n">${at(o, 7)}</td><td class="n">${at(o, 30)}</td><td class="n">${at(o, 90)}</td><td class="n" title="${o.now_day}">${fmt(o.now)}</td></tr>`).join("")}</tbody></table></div>`;
}

/**
 * /replay: the term finder run on the past year from the store as it is today. Labelled as a replay on the page
 * itself, with what it cannot know, so it is never read as the track record.
 */
export async function replayPage() {
  const y = await load<Replay | null>("/data/index/replay.json").catch(() => null);
  title("Replay");
  const head = `<h1>Replay of the past year</h1>
<div class="card note"><p><b>A replay, not a track record.</b> The term finder is run again on every week of the past year, using the launch dates of the extensions in the store today, and each term is shown with the users its extensions have now. Nothing here was called at the time. The calls the scan really made are on the <a href="/record">Track record</a>.</p>
<ul><li><b>No daily user counts from the past.</b> Only today’s counts are known, so the verdict (Build now, Watch, Skip), which needs a leader’s pace at the time, is not replayed. Only the finder is.</li>
<li><b>Extensions that left the store are missing.</b> Most of what failed was taken down, so the shares that reached 1,000 users here are higher than they were.</li></ul></div>`;
  if (!y || !y.rows.length) return void (app.innerHTML = `${head}<div class="card"><p class="meta">The replay has not run yet: it needs the store-wide backfill.</p></div>`);
  const item = (id: string, name: string) => `<a href="/item?id=${q(id)}">${esc(name)}</a>`;
  const tile = ([v, l]: [string, string]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  app.innerHTML = `${head}
<div class="tiles">${([[fmt(y.terms), "new terms found"], [pct(y.leaders.k1, y.leaders.n), "have an extension at 1,000+ today"], [pct(y.leaders.k10, y.leaders.n), "have one at 10,000+"]] as [string, string][]).map(tile).join("")}</div>
<h2>Base rates</h2>
<div class="card scroll"><table><thead><tr><th>extensions</th><th class="n">count</th><th class="n">reached 1,000</th><th class="n">reached 10,000</th></tr></thead><tbody>
<tr><td>launched after their term was found</td><td class="n">${fmt(y.late.n)}</td><td class="n">${pct(y.late.k1, y.late.n)}</td><td class="n">${pct(y.late.k10, y.late.n)}</td></tr>
<tr><td>every extension of the same categories and months</td><td class="n">${fmt(y.base.n)}</td><td class="n">${pct(y.base.k1, y.base.n)}</td><td class="n">${pct(y.base.k10, y.base.n)}</td></tr></tbody></table>
<p class="meta">When the two lines are close, a new term on its own says little about how a launch will do: timing, demand and the leader matter more.</p></div>
<h2>What launching late costs</h2>
<div class="card scroll">${bandsTable(y.payoff)}
<p class="meta">From ${fmt(y.payoff.waves)} ${plural(y.payoff.waves, "wave")} found from ${y.from} to ${y.to}, as the store was on ${y.day}.</p></div>
<h2>Every term found</h2>
<div class="card scroll"><table><thead><tr><th>found</th><th>term</th><th class="n">extensions then</th><th class="n">launched after</th><th>biggest today</th><th class="n">users</th><th class="n">biggest launched after</th></tr></thead>
<tbody>${y.rows.map((o) => `<tr><td class="mono nw">${o.day}</td><td><a class="t" href="/items?q=${q(o.term)}" translate="no">${esc(o.term)}</a></td><td class="n">${fmt(o.then)}</td><td class="n">${fmt(o.after)}</td><td translate="no">${item(o.id, o.name)}</td><td class="n">${fmt(o.users)}</td><td class="n">${o.after ? fmt(o.after_users) : ""}</td></tr>`).join("")}</tbody></table>
${y.terms > y.rows.length ? `<p class="meta">The latest ${fmt(y.rows.length)} of ${fmt(y.terms)}.</p>` : ""}</div>`;
}
