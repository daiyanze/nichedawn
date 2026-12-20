/**
 * Pages and blocks added around the scan's own pages: the instant check (/check), alerts and data
 * (/export), and the openings block of a day page.
 */
import type { Alert } from "../src/alerts";
import type { CheckResult } from "../src/live";
import type { DayData, DayMeta, Gap } from "../src/types";
import { bindBrief, briefHtml } from "./brief";
import { chip, facts, icon, plural, VERDICT_LABEL } from "./ui";
import { app, esc, fmt, load, q, title } from "./site";

const GAP_LABEL: Record<Gap["kind"], [string, string]> = { delisted: ["s-new", "Delisted"], stale: ["s-heating", "Stale leader"], low_rating: ["s-crowded", "Low-rated leader"] };

/** Openings of one day: terms whose biggest extension left the store or stopped being updated. */
export function gapsBlock(d: DayData): string {
  const gaps = d.gaps ?? [];
  if (!gaps.length) return "";
  const rows = gaps.map((g) => `<tr><td>${chip(...GAP_LABEL[g.kind])}</td><td>${g.term ? `<a class="t" href="/term?t=${q(g.term)}">${esc(g.term)}</a>` : "<span class='meta'>no checked term</span>"}</td>
<td>${icon(g.id)}<a href="/item?id=${g.id}">${esc(g.name)}</a></td><td class="n">${fmt(g.users)}</td><td>${g.kind === "stale" ? `no update for ${fmt(g.days)} days` : g.kind === "low_rating" ? `rated ${g.rating} from ${fmt(g.ratings)} ratings` : "left the store since the last snapshot"}</td></tr>`);
  return `<h2>Openings</h2>
<p class="sub" title="The biggest extension of a term left the store, has had no update for a year, or is rated under 3.5. Only extensions the scan has read can show up here."><a href="/data/runs/${d.day}/gaps.json">gaps.json</a></p>
<div class="card scroll"><table><thead><tr><th>signal</th><th>term</th><th>extension</th><th class="n">users</th><th>what happened</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

/** /check: type a term, get the scan's verdict for it now. The term lives in the address (?t=). */
export async function checkPage() {
  const t0 = new URLSearchParams(location.search).get("t") ?? "";
  title("Check a term");
  app.innerHTML = `<h1>Check a term</h1>
<form class="fbar" id="cf"><label for="ct">Term</label><input type="search" id="ct" name="t" maxlength="60" placeholder="claude export" required value="${esc(t0)}" style="flex:1;min-width:12rem">
<button type="submit">Check</button></form><div id="cr" aria-live="polite"></div>`;
  const out = document.getElementById("cr")!, input = document.getElementById("ct") as HTMLInputElement;

  async function run(term: string) {
    out.innerHTML = `<p class="loading">Reading the store… this can take a few seconds the first time a term is checked.</p>`;
    let r: CheckResult & { error?: string };
    try {
      r = await (await fetch(`/api/check?term=${q(term)}`)).json();
    } catch (e) {
      return void (out.innerHTML = `<p class="err">The check failed: ${esc(e)}</p>`);
    }
    if (r.error) return void (out.innerHTML = `<p class="err">${esc(r.error)}</p>`);
    const notes: string[] = [];
    if (r.partial) notes.push(`A first look only: ${fmt(r.counted)} of ${fmt(r.matched)} matching extensions were counted${r.failed ? ` (${r.failed} pages could not be read)` : ""}. A broad term needs more words.`);
    if (r.busy) notes.push("The store is limiting how fast we can read it, so these numbers are from the scan's last reading of each extension.");
    notes.push(`Name list of ${esc(r.day || "n/a")}; ${fmt(r.read)} store ${plural(r.read, "page")} read now.`);
    out.innerHTML = `${notes.map((n) => `<p class="meta">${n}</p>`).join("")}${briefHtml(r.brief, { esc, fmt })}`;
    bindBrief(out, r.brief);
  }

  (document.getElementById("cf") as HTMLFormElement).onsubmit = (e) => {
    e.preventDefault();
    const term = input.value.trim();
    if (!term) return;
    history.replaceState(null, "", `/check?t=${q(term)}`);
    void run(term);
  };
  if (t0) void run(t0);
  else input.focus();
}

export const ALERT_CHIP: Record<Alert["kind"], [string, string]> = { GO: ["v-go", VERDICT_LABEL.GO], WATCH: ["v-watch", VERDICT_LABEL.WATCH], ...GAP_LABEL };

/** /export: how to follow the scan (feed, Slack, e-mail, MCP) and every file that can be downloaded. */
export async function exportPage() {
  const [alerts, days] = await Promise.all([load<Alert[]>("/data/feed.json"), load<Record<string, DayMeta>>("/data/index/days.json")]);
  const ds = Object.keys(days).sort().reverse();
  const o = location.origin;
  title("Alerts and data");
  const files = (d: string) => ["day.json", "judged.csv", "report.csv", "new.csv", "gaps.json", "summary.md"].map((f) => `<a href="/data/runs/${d}/${f}">${f}</a>`);
  const arows = alerts.slice(0, 60).map((a) => `<tr><td class="mono">${a.day}</td><td>${chip(...ALERT_CHIP[a.kind])}</td><td>${a.term ? `<a class="t" href="/term?t=${q(a.term)}">${esc(a.term)}</a>` : ""}</td><td>${esc(a.text)}</td></tr>`);
  app.innerHTML = `<h1>Alerts and data</h1>
<h2>Alerts</h2>
<div class="card"><p>An alert is a term the scan newly called Build now or Watch, or a new opening (a leader delisted or gone stale), compared with the day before.</p>
<p><b>Feed</b>: <a href="/feed.xml" target="_blank">${esc(o)}/feed.xml</a> (Atom, last 30 days).</p>
<p><b>Slack and e-mail</b>: sent once a day after the scan when the repository has the secrets <code>SLACK_WEBHOOK_URL</code>, or <code>RESEND_API_KEY</code> with <code>ALERT_EMAIL_FROM</code> and <code>ALERT_EMAIL_TO</code>.</p></div>
<h2>Latest alerts</h2>
<div class="card scroll">${arows.length ? `<table><thead><tr><th>day</th><th>kind</th><th>term</th><th>why</th></tr></thead><tbody>${arows.join("")}</tbody></table>` : "<p class='meta'>Nothing yet.</p>"}</div>
<h2>Downloads</h2>
<div class="card"><p><a href="/data/export/terms.csv">terms.csv</a>: every checked term on every day (entrants, their users, leader users, verdict, score).</p>
<p>${facts([`<a href="/data/index/days.json">days.json</a>`, `<a href="/data/index/terms.json">terms.json</a>`, `<a href="/data/feed.json">feed.json</a>`])}</p>
<table><thead><tr><th>day</th><th>files</th></tr></thead><tbody>${ds.slice(0, 30).map((d) => `<tr><td class="mono"><a href="/day/${d}">${d}</a></td><td>${facts(files(d))}</td></tr>`).join("")}</tbody></table></div>
<h2>For AI assistants (MCP)</h2>
<div class="card"><p>An MCP server at <code>${esc(o)}/mcp</code> (HTTP) lets an assistant list days, read a day's terms and openings, read a term's history and alerts, and run the instant check.</p>
<pre class="mono" style="white-space:pre-wrap">claude mcp add --transport http nichedawn ${esc(o)}/mcp</pre></div>`;
}
