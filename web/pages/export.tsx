/** /export: how to follow the scan (feed, Slack, e-mail) and every file that can be downloaded. */
import { On } from "../components/on";
import { stopped } from "../lib/stopped";
import type { Alert } from "../../src/alerts";
import type { DayMeta } from "../../src/types";
import type { PageCtx } from "../../lean";
import { overNote } from "../components/login";
import { readUses } from "../lib/left";
import { creditsAt } from "../lib/uses";
import { over, shut } from "../lib/me";
import { Facts } from "../components/ui";
import { feedKey, load, q, show, title } from "../lib/site";
import { ALERT_CHIP, AlertChip } from "../components/alerts";
import { dataTable, localRows, type Col } from "../components/datatable";
import { DAYS } from "../lib/files";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/data/feed.json", DAYS];

/** /export: how to follow the scan (feed, Slack, e-mail) and every file that can be downloaded, while files are open. */
export default async function exportPage(ctx: PageCtx) {
  const name = stopped("download") ? "Alerts" : "Alerts and data";
  // sent here by a file that was refused (src/index.ts)
  if (ctx.query.has("over")) {
    const u = await readUses(), f = u?.features.find((x) => x.id === "download");
    if (u && f?.limit && f.used >= f.limit) {
      title(name);
      over.value = { error: "", feature: "download", limit: f.most !== null && f.used >= f.most ? f.most : f.limit, resets: u.resets, member: null, pro: null, credits: creditsAt(u, "download") };
      return overNote();
    }
  }
  const [alerts, days] = await Promise.all([load<Alert[]>("/data/feed.json"), load<Record<string, DayMeta>>("/data/index/days.json")]);
  const key = await feedKey(), feed = `${location.origin}/feed.xml${key ? `?k=${key}` : ""}`;
  const ds = Object.keys(days).sort().reverse();
  title(name);
  const files = (d: string) => ["day.json", "judged.csv", "report.csv", "new.csv", "gaps.json", "summary.md"].map((f) => <a href={`/data/runs/${d}/${f}`}>{f}</a>);
  const table = <div id="alerts"></div> as HTMLElement;
  show(
    <h1>{name}</h1>,
    <h2>Alerts</h2>,
    <div class="card">
      <p>An alert is a term the scan newly called Build now or Watch, or a new opening (a leader delisted or gone stale), compared with the day before.</p>
      <On f="feed"><p><b>Feed</b>: <a href={feed} target="_blank">{feed}</a> (Atom, last 30 days).</p></On>
      <p><b>Slack and e-mail</b>: sent once a day after the scan when the repository has the secrets <code>SLACK_WEBHOOK_URL</code> or <code>ALERT_EMAIL_TO</code>.</p>
    </div>,
    <h2>Latest alerts</h2>,
    table,
    // nothing to take while files are closed to this person (/app/admin/limits)
    ...(shut("download") ? [] : [<h2>Downloads</h2>, <div class="card">
      <p><a href="/data/export/terms.csv">terms.csv</a>: every checked term on every day (entrants, their users, leader users, verdict, score).</p>
      <p><Facts>{[<a href="/data/index/days.json">days.json</a>, <a href="/data/index/terms.json">terms.json</a>, <a href="/data/feed.json">feed.json</a>]}</Facts></p>
      <table>
        <thead><tr><th>day</th><th>files</th></tr></thead>
        <tbody>{ds.slice(0, 30).map((d) => <tr><td class="mono"><a href={`/day/${d}`}>{d}</a></td><td><Facts>{files(d)}</Facts></td></tr>)}</tbody>
      </table>
    </div>]),
  );
  if (!alerts.length) return void table.append(<p class="meta">Nothing yet.</p>);
  const alertDays = alerts.map((a) => a.day).sort();
  const cols: Col<Alert>[] = [
    { key: "day", label: "day", type: "date", range: [alertDays[0], alertDays[alertDays.length - 1]], value: (a) => a.day, cell: (a) => <span class="mono nw">{a.day}</span> },
    { key: "kind", label: "kind", type: "cat", value: (a) => a.kind, choice: (v) => ALERT_CHIP[v as Alert["kind"]]?.[1] ?? v, cell: (a) => <AlertChip kind={a.kind} /> },
    { key: "term", label: "term", type: "text", value: (a) => a.term ?? "", cell: (a) => (a.term ? <a class="t" href={`/term?t=${q(a.term)}`}>{a.term}</a> : "") },
    { key: "why", label: "why", type: "text", sort: false, value: (a) => a.text, cell: (a) => <>{a.text}</> },
  ];
  const at = new Map(alerts.map((a, i) => [a, i]));
  dataTable<Alert>(table, {
    cols, order: "day", dir: "desc", empty: "No alert passes these filters.",
    // the feed's own order: newest day first, then the biggest leaders
    load: localRows(alerts, cols, (a, b) => at.get(a)! - at.get(b)!),
  });
}
