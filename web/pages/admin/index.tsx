/** /admin: is today's data up, what is there to do, what ran today, and how many people there are. */
import type { AdminHome, AdminRun, JobName } from "../../../src/me";
import { isBehind } from "../../../src/runs";
import { Html } from "../../../lean";
import { bars } from "../../components/bars";
import { count, FRESH, freshNote, JOB, result } from "../../components/jobs";
import { clock, took } from "../../lib/when";
import { BASE, load, show, title } from "../../lib/site";

const HOUR = 3600_000, FIRST = 6;
const QUOTA: Record<AdminHome["site"]["full"][number]["id"], string> = { size: "Database storage", mail: "Mails", rows: "Database rows read", requests: "Requests" };
interface Todo { what: string; why: string; to: string; go: string }

function todos(h: AdminHome): Todo[] {
  const { site, people } = h, asked = h.waiting.requests, wins = h.waiting.wins, sponsors = h.waiting.sponsors, refunds = h.waiting.pro;
  return [
    ...(site.failing ? [{ what: `${count(site.errors)} of ${count(site.requests)} requests failed in 24 hours`, why: "", to: "/admin/monitor", go: "See monitoring" }] : []),
    ...h.fresh.filter(isBehind).map((f) => ({ what: f.day === null ? `${FRESH[f.id][0]}: none yet` : f.behind ? `${FRESH[f.id][0]} is ${f.behind} ${f.behind === 1 ? "day" : "days"} old` : "A newer scan is waiting", why: f.day && !f.behind ? "" : freshNote(f, h.now), to: "/admin/pipeline", go: "See the pipeline" })),
    ...site.full.map((q) => ({ what: `${QUOTA[q.id]} at ${Math.round((q.used / q.of) * 100)}% of this month's allowance`, why: "", to: "/admin/monitor", go: "See monitoring" })),
    ...(people.odd ? [{ what: `${people.odd} ${people.odd === 1 ? "person stands" : "people stand"} out`, why: "Far more requests than usual today", to: "/admin/users?show=odd", go: "See who" }] : []),
    ...(asked ? [{ what: `${asked} ${asked === 1 ? "publisher is" : "publishers are"} waiting for an answer`, why: "Corrections and removal", to: "/admin/requests", go: "See the requests" }] : []),
    ...(refunds ? [{ what: `${refunds} ${refunds === 1 ? "person wants" : "people want"} the money for Pro back`, why: "Send it back in Stripe", to: "/admin/pro", go: "See the orders" }] : []),
    ...(wins ? [{ what: `${wins} ${wins === 1 ? "extension is" : "extensions are"} waiting to be shown`, why: "Sent in for the Wins page", to: "/admin/wins", go: "Look at them" }] : []),
    ...(sponsors ? [{ what: `${sponsors} ${sponsors === 1 ? "sponsor is" : "sponsors are"} waiting for you`, why: "Applications, new text, and money to send back", to: "/admin/sponsors", go: "See the sponsors" }] : []),
  ];
}

/** The day so far: a lane for each job, a bar for each run. A label that would sit on the one before it is left to the bar's tip. */
const Day = ({ h }: { h: AdminHome }) => {
  const midnight = Date.parse(`${h.day}T00:00:00+09:00`), from = midnight + Math.min(FIRST, Math.floor((h.today[0].started - midnight) / HOUR)) * HOUR;
  const span = Math.max(2 * HOUR, Math.ceil((h.now - from) / HOUR) * HOUR), step = Math.max(1, Math.ceil(span / HOUR / 5)), at = (ms: number) => ((ms - from) / span) * 100;
  const hours = Array.from({ length: Math.floor(span / HOUR / step) + 1 }, (_, i) => i * step), jobs = (Object.keys(JOB) as JobName[]).filter((j) => h.today.some((r) => r.job === j));
  const Lane = ({ runs }: { runs: AdminRun[] }) => {
    let free = -1;
    return <div class="adlane">{runs.map((r) => {
      const x = at(r.started), odd = !r.ok && !!r.facts.problems?.length, time = clock(r.started, h.now), said = r.ok ? (r.job === "deploy" ? "Done" : result(r)) : odd ? "With problems" : "Failed", end = x > 75, fits = (end ? at(r.ended) - 24 : x) >= free;
      if (fits) free = end ? at(r.ended) + 1 : x + 24;
      return <>{fits && <span class={end ? "end" : ""} style={`left:${(end ? Math.min(100, at(r.ended)) : x).toFixed(2)}%`}>{time} <span>{said}</span></span>}<i class={r.ok ? "" : odd ? "odd" : "bad"} title={`${time}, ${took(r.ended - r.started)}`} style={`left:${Math.min(x, 99.4).toFixed(2)}%;width:${(at(r.ended) - x).toFixed(2)}%`}></i></>;
    })}</div>;
  };
  return (
    <div class="adday">
      <span></span><div class="hours">{hours.map((k) => <span style={`left:${((k * HOUR) / span) * 100}%`}>{clock(from + k * HOUR, h.now).slice(-5)}</span>)}</div>
      {jobs.map((j) => <><span>{JOB[j]}</span><Lane runs={h.today.filter((r) => r.job === j)} /></>)}
    </div>
  );
};

export default async function adminHome() {
  title("Admin");
  const h = await load<AdminHome>("/api/admin/home"), list = todos(h), data = h.fresh.find((f) => f.id === "list")!, p = h.people;
  const head = data.day === h.day ? "Today's data is up" : data.behind === 0 ? "Today's scan is still to come" : "Today's data is not up yet";
  show(
    <div class="phead"><h1>{`${head}, ${list.length ? `${list.length} ${list.length === 1 ? "thing" : "things"} to look at` : "nothing to do"}`}</h1><span class="meta">{`${h.day.slice(5)} ${clock(h.now, h.now)}`}</span></div>,
    list.length > 0 && <ul class="adtodo">{list.map((t) => <li><div><span>{t.what}</span>{t.why && <span class="meta">{t.why}</span>}</div><a href={BASE + t.to}>{t.go}</a></li>)}</ul>,
    <section class="adsec"><h2>What ran today</h2>{h.today.length ? <Day h={h} /> : <p class="meta">No run yet today</p>}</section>,
    <section class="adsec"><div class="adtop"><h2>People</h2><a href={`${BASE}/admin/users`}>All people</a></div>
      <div class="adpeople">
        <figure class="adbars"><Html html={bars(p.days.map((d) => ({ at: d.day.slice(5), n: d.n })), 480, 120)} /><figcaption class="meta">New accounts a day</figcaption></figure>
        <dl class="adfacts">{([["Accounts", p.all], ["Used in 7 days", p.week], ["Connected with a token in 7 days", p.token]] as [string, number][]).map(([k, v]) => <div><dt>{k}</dt><dd>{count(v)}</dd></div>)}</dl>
      </div>
    </section>,
  );
}
