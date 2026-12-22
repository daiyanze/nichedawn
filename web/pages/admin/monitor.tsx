/** /admin/monitor: how much the site answers, what fails, and how much of the month's allowance is used. ?range= is the state of the page. */
import type { AdminMonitor, MonitorRange } from "../../../src/me";
import { nearlyFull, tooManyErrors } from "../../../src/alarm";
import { action, setQuery, signal, type PageCtx } from "../../../lean";
import { Cols } from "../../components/cols";
import { RANGE, RangePick, rangeFrom } from "../../components/range";
import { clock } from "../../lib/when";
import { BASE, load, q, send, show, title } from "../../lib/site";

const QUOTA: Record<AdminMonitor["quotas"][number]["id"], string> = { size: "Database storage", mail: "Mails", rows: "Database rows read", requests: "Requests" };

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const amount = (id: string, v: number) => (id === "size" ? (v >= 1e9 ? `${(v / 1e9).toFixed(1).replace(".0", "")} GB` : `${n(v / 1e6)} MB`) : v >= 1e8 ? `${(v / 1e9).toFixed(1).replace(".0", "")} billion` : n(v));
const share = (v: number) => (v > 0 && v < 0.01 ? "Under 1%" : `${Math.round(v * 100)}%`);

/** The page's conclusion, and one line on it when there is something to say. */
function verdict(m: AdminMonitor): [head: string, line: string] {
  if (!m.since) return ["Nothing has been counted yet", ""];
  if (tooManyErrors(m)) return ["Many requests fail", ""];
  if (m.quotas.some(nearlyFull)) return ["A plan's limit is close", ""];
  if (m.store) return ["The site is fine, the Chrome store is slow", "The store asked us to wait, so the instant check answers from the last scan for a while. This passes by itself"];
  return ["The site is fine", ""];
}

/** Alarms and the day's alerts go to the addresses of ALERT_EMAIL_TO: does a mail get there? */
const TestMail = () => {
  const sent = signal<string[] | null>(null);
  const test = action(() => send<{ to: string[] }>("/api/admin/test-mail"), { done: ({ to }) => { sent.value = to; } });
  return (
    <div class="adtest">
      <button type="button" disabled={() => test.busy.value} onClick={() => { sent.value = null; void test.run(); }}>Send a test mail</button>
      {() => test.error.value ? <span class="ferr" role="alert">{test.error.value}</span> : sent.value && <span class="meta" role="status"><span>Sent to</span> <b translate="no">{sent.value.join(", ")}</b></span>}
    </div>
  );
};

const Body = ({ m }: { m: AdminMonitor }) => {
  const [head, line] = verdict(m), now = m.now, step = RANGE.find((r) => r[0] === m.range)![2], many = m.oneLimited > m.limited / 2 && m.oneLimited > 1, time = { from: m.points[0].at, step: m.step, now };
  const rows: [name: string, value: string, points: number[], note: string, on: boolean][] = [
    ["Errors", n(m.errors), m.points.map((p) => p.errors), m.errors ? `${((m.errors / Math.max(1, m.requests)) * 100).toFixed(2)}% of requests` : "", false],
    ["Rate limited", n(m.limited), m.points.map((p) => p.limited), many ? `${n(m.oneLimited)} of them from one person` : "", many],
    ["Database queries", m.db ? `${n(m.db.ms)} ms` : "No queries", m.points.map((p) => p.db), m.db?.slow ? `99 in 100 take under ${n(m.db.slow)} ms` : "", false],
  ];
  return (
    <>
      <p class="adline"><b>{head}</b>{line && <span class="meta">{line}</span>}</p>
      <p class="adbig"><span>Requests</span><b>{n(m.requests)}</b>{m.requests > 0 && <span class="meta">{`at most ${n(Math.max(...m.points.map((p) => p.requests)))} in ${step}`}</span>}</p>
      <figure class="admain" role="img" aria-label={`Requests: ${m.points.map((p) => p.requests).join(", ")}`}><Cols main points={m.points.map((p) => p.requests)} {...time} /><figcaption><span>{clock(m.points[0].at, now)}</span>{m.since && m.since > m.points[0].at && <span>{`Counting began ${clock(m.since, now)}`}</span>}<span>Now</span></figcaption></figure>
      <ul class="adsmall">{rows.map(([name, value, points, note, on]) => (
        <li><span>{name}</span><b>{value}</b><Cols points={points} {...time} on={on} unit={name === "Database queries" ? "ms" : ""} /><span class="meta">{on ? <a href={`${BASE}/admin/users?show=odd`}>{note}</a> : note}</span></li>
      ))}</ul>
      <section class="adsec"><h2>Recent errors</h2>
        {m.faults.length ? <div class="adlist"><table class="adfaults">
          <thead><tr><th>Error</th><th>Path</th><th class="n">Times</th><th>Last</th></tr></thead>
          <tbody>{m.faults.map((f) => <tr><td>{f.message}</td><td translate="no">{f.path}</td><td class="n">{n(f.n)}</td><td>{clock(f.last, now)}</td></tr>)}</tbody>
        </table></div> : <p class="meta">No errors</p>}
      </section>
      <section class="adsec"><h2>This month's allowance</h2>
        <div class="adlist"><table>
          <thead><tr><th>Item</th><th class="n">Used</th><th class="n">Included</th><th class="n">Share</th></tr></thead>
          <tbody>{m.quotas.map((x) => <tr><td>{QUOTA[x.id]}</td><td class="n">{amount(x.id, x.used)}</td><td class="n">{amount(x.id, x.of)}</td><td class="n">{nearlyFull(x) ? <span class="chipst u-odd"><i></i>{share(x.used / x.of)}</span> : share(x.used / x.of)}</td></tr>)}</tbody>
        </table></div>
        <p class="meta adrule">Checked once a day. A mail goes out when more than 1% of a day's requests fail, or when 80% of an allowance is used</p>
        <TestMail />
      </section>
    </>
  );
};

export default async function monitorPage(ctx: PageCtx) {
  title("Monitoring");
  const range = signal<MonitorRange>(rangeFrom(ctx.query.get("range")));
  const read = (r: MonitorRange) => load<AdminMonitor>(`/api/admin/monitor?range=${q(r)}`);
  const m = signal(await read(range.peek()));
  const change = action(async (r: MonitorRange) => { const got = await read(r); if (range.peek() === r) m.value = got; });
  show(
    <div class="phead"><h1>Monitoring</h1><RangePick range={range} pick={(id) => { range.value = id; setQuery({ range: id === "24h" ? "" : id }); void change.run(id); }} /></div>,
    <>{() => change.error.value && <p class="ferr" role="alert">{change.error.value}</p>}</>,
    <>{() => <Body m={m.value} />}</>,
  );
}
