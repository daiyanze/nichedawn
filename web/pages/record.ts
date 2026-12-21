/** /record: what became of every term the scan flagged, and what launching late costs. */
import type { Checkpoint, Payoff, TrackRecord } from "../../src/record";
import { chip, help, plural, VERDICT_LABEL } from "../components/ui";
import { app, esc, fmt, load, q, title } from "../lib/site";
import { band, pct } from "../components/payoff";
import { PAYOFF, RECORD } from "../lib/files";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [RECORD, PAYOFF];

const bandsTable = (p: Payoff) => `<table><thead><tr><th>launched after the first entrant</th><th class="n">extensions</th><th class="n">median users</th><th class="n">median users per day</th><th class="n">reached 1,000</th></tr></thead>
<tbody>${p.bands.map((b) => `<tr><td>${band(b)}</td><td class="n">${fmt(b.n)}</td><td class="n">${b.n ? fmt(b.median_users) : ""}</td><td class="n">${b.n ? b.median_pace : ""}</td><td class="n">${b.n ? pct(b.k1, b.n) : ""}</td></tr>`).join("")}</tbody></table>`;

/** /record: what became of every term the scan flagged, and what launching late costs. Nothing on it is picked by hand. */
export default async function recordPage() {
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
