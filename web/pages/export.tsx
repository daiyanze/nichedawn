/** /export: how to follow the scan (feed, Slack, e-mail, MCP) and every file that can be downloaded. */
import type { Alert } from "../../src/alerts";
import type { DayMeta } from "../../src/types";
import { Facts } from "../components/ui";
import { load, q, show, title } from "../lib/site";
import { AlertChip } from "../components/alerts";
import { DAYS } from "../lib/files";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/data/feed.json", DAYS];

/** /export: how to follow the scan (feed, Slack, e-mail, MCP) and every file that can be downloaded. */
export default async function exportPage() {
  const [alerts, days] = await Promise.all([load<Alert[]>("/data/feed.json"), load<Record<string, DayMeta>>("/data/index/days.json")]);
  const ds = Object.keys(days).sort().reverse();
  const o = location.origin;
  title("Alerts and data");
  const files = (d: string) => ["day.json", "judged.csv", "report.csv", "new.csv", "gaps.json", "summary.md"].map((f) => <a href={`/data/runs/${d}/${f}`}>{f}</a>);
  const latest = alerts.slice(0, 60);
  show(
    <h1>Alerts and data</h1>,
    <h2>Alerts</h2>,
    <div class="card">
      <p>An alert is a term the scan newly called Build now or Watch, or a new opening (a leader delisted or gone stale), compared with the day before.</p>
      <p><b>Feed</b>: <a href="/feed.xml" target="_blank">{o}/feed.xml</a> (Atom, last 30 days).</p>
      <p><b>Slack and e-mail</b>: sent once a day after the scan when the repository has the secrets <code>SLACK_WEBHOOK_URL</code>, or <code>RESEND_API_KEY</code> with <code>ALERT_EMAIL_FROM</code> and <code>ALERT_EMAIL_TO</code>.</p>
    </div>,
    <h2>Latest alerts</h2>,
    <div class="card scroll">
      {latest.length ? (
        <table>
          <thead><tr><th>day</th><th>kind</th><th>term</th><th>why</th></tr></thead>
          <tbody>
            {latest.map((a) => (
              <tr><td class="mono">{a.day}</td><td><AlertChip kind={a.kind} /></td><td>{a.term ? <a class="t" href={`/term?t=${q(a.term)}`}>{a.term}</a> : ""}</td><td>{a.text}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p class="meta">Nothing yet.</p>}
    </div>,
    <h2>Downloads</h2>,
    <div class="card">
      <p><a href="/data/export/terms.csv">terms.csv</a>: every checked term on every day (entrants, their users, leader users, verdict, score).</p>
      <p><Facts>{[<a href="/data/index/days.json">days.json</a>, <a href="/data/index/terms.json">terms.json</a>, <a href="/data/feed.json">feed.json</a>]}</Facts></p>
      <table>
        <thead><tr><th>day</th><th>files</th></tr></thead>
        <tbody>{ds.slice(0, 30).map((d) => <tr><td class="mono"><a href={`/day/${d}`}>{d}</a></td><td><Facts>{files(d)}</Facts></td></tr>)}</tbody>
      </table>
    </div>,
    <h2>For AI agents (MCP)</h2>,
    <div class="card"><p>An MCP server at <code>{o}/mcp</code> lets an agent read the scan, check a term and look up extensions. <a href="/agent">Agent</a> has a prompt that sets it up in one paste.</p></div>,
  );
}
