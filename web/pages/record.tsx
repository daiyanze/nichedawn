/** /record: what became of every term the scan flagged, and what launching late costs. */
import { On } from "../components/on";
import { stopped } from "../lib/stopped";
import type { Checkpoint, Payoff, RuleRecord, TrackRecord } from "../../src/record";
import { Chip, Help, plural, VERDICT_LABEL } from "../components/ui";
import { fmt, load, q, show, title } from "../lib/site";
import { band, pct } from "../components/payoff";
import { PAYOFF, RECORD } from "../lib/files";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => [RECORD, PAYOFF];

function BandsTable({ p }: { p: Payoff }) {
  return (
    <table>
      <thead><tr><th>launched after the first entrant</th><th class="n">extensions</th><th class="n">median users</th><th class="n">median users per day</th><th class="n">reached 1,000</th></tr></thead>
      <tbody>
        {p.bands.map((b) => (
          <tr><td>{band(b)}</td><td class="n">{fmt(b.n)}</td><td class="n">{b.n ? fmt(b.median_users) : ""}</td><td class="n">{b.n ? b.median_pace : ""}</td><td class="n">{b.n ? pct(b.k1, b.n) : ""}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

/** What launching late costs: the payoff bands, with where they come from. Nothing when no band has a launch. */
function Pay({ p }: { p: Payoff | null }) {
  if (!p || !p.bands.some((b) => b.n)) return null;
  const from = p.from && stopped("replay")
    ? `From ${fmt(p.waves)} ${plural(p.waves, "wave")} of the past year, with today’s user counts. Extensions younger than 30 days are left out.`
    : p.from
    ? <>From {fmt(p.waves)} {plural(p.waves, "wave")} of the past year in the <a href="/replay">Replay</a>, with today’s user counts. Extensions younger than 30 days are left out.</>
    : `From ${fmt(p.waves ?? 0)} ${plural(p.waves ?? 0, "wave")} in the scan of ${p.day}: terms with two or more new extensions and no 10,000+ one. Extensions younger than a week are left out.`;
  return (
    <>
      <h2>What launching late costs</h2>
      <div class="card scroll"><BandsTable p={p} /><p class="meta">{from}</p></div>
    </>
  );
}

const Flag = ({ v }: { v: string }) => <Chip cls={v === "GO" ? "v-go" : "v-watch"} label={VERDICT_LABEL[v] ?? v} />;

/** /record: what became of every term the scan flagged, and what launching late costs. Nothing on it is picked by hand. */
export default async function recordPage() {
  const [r, p] = await Promise.all([
    load<TrackRecord | null>("/data/record.json").catch(() => null),
    load<Payoff | null>("/data/index/payoff.json").catch(() => null),
  ]);
  title("Track record");
  const head = <h1>Track record<Help>A term is listed from the first day the scan called it Build now or Watch and is read again 7, 30 and 90 days later, whether it grew or not. The count is the users of its biggest new extension.</Help></h1>;
  const see = <On f="replay" or={<p class="meta">Calls made by the daily scan and read again later.</p>}><p class="meta">Calls made by the daily scan and read again later. For the past year before the scan began, see the <a href="/replay">Replay</a>.</p></On>;
  if (!r) return show(head, see, <Pay p={p} />, <div class="card"><p>No term has been flagged yet.</p></div>);
  const cell = (c: Checkpoint, k: "k1" | "k10") => (c.measured ? `${c[k]} of ${c.measured}` : "");
  const lines = (x: RuleRecord, v: "GO" | "WATCH") => x[v] > 0 && x.checkpoints[v].map((c) => (
    <tr>
      <td>{`Version ${x.rule}`}</td><td><Flag v={v} /></td><td class="n">{c.days} days</td><td class="n">{c.due ? `${c.measured} of ${c.due}` : ""}</td>
      <td class="n">{cell(c, "k1")}</td><td class="n">{cell(c, "k10")}</td><td class="n">{c.measured ? fmt(c.median) : ""}</td>
    </tr>
  ));
  const any = r.rules.some((x) => [...x.checkpoints.GO, ...x.checkpoints.WATCH].some((c) => c.measured));
  const at = (o: TrackRecord["rows"][number], h: number) => (o.at[h] === undefined ? "" : fmt(o.at[h]));
  const tiles: [string, string][] = [
    [fmt(r.flagged), "terms flagged"], [r.from, "first flag"],
    [fmt(r.rows.filter((o) => o.now >= 1000 && o.users < 1000).length), "grew past 1,000 users since"], [fmt(r.rows.filter((o) => o.taken).length), "now taken (10,000+)"],
  ];
  show(
    head,
    <div class="tiles">{tiles.map(([v, l]) => <div class="tile"><div class="v">{v}</div><div class="l">{l}</div></div>)}</div>,
    see,
    r.rules.length > 1 && (
      <>
        <h2>By version of the rules<Help>The rules changed in December 2026. Version 1 skipped every term more than 14 days old. Version 2 asks whether people install the new extensions. Earlier calls stay as they were published, and each version is counted on its own.</Help></h2>
        <div class="card scroll">
          <table>
            <thead><tr><th>rules</th><th>first flag</th><th class="n">Build now</th><th class="n">Watch</th></tr></thead>
            <tbody>{r.rules.map((x) => <tr><td>{`Version ${x.rule}`}</td><td class="mono">{x.from}</td><td class="n">{fmt(x.GO)}</td><td class="n">{fmt(x.WATCH)}</td></tr>)}</tbody>
          </table>
        </div>
      </>
    ),
    <h2>After 7, 30 and 90 days</h2>,
    <div class="card scroll">
      <table>
        <thead><tr><th>rules</th><th>flagged as</th><th class="n">after</th><th class="n">read again</th><th class="n">leader at 1,000+</th><th class="n">leader at 10,000+</th><th class="n">median leader users</th></tr></thead>
        <tbody>{r.rules.map((x) => <>{lines(x, "GO")}{lines(x, "WATCH")}</>)}</tbody>
      </table>
      {any ? "" : <p class="meta">The first flags are from {r.from}; the 7-day readings start a week after that.</p>}
    </div>,
    <Pay p={p} />,
    <h2>Every flagged term</h2>,
    <div class="card scroll">
      <table>
        <thead><tr><th>flagged</th><th>rules</th><th>as</th><th>term</th><th class="n">leader users then</th><th class="n">after 7 days</th><th class="n">30</th><th class="n">90</th><th class="n">latest</th></tr></thead>
        <tbody>
          {r.rows.slice(0, 500).map((o) => (
            <tr>
              <td class="mono">{o.day}</td><td>{`Version ${o.rule}`}</td><td><Flag v={o.verdict} /></td><td><a class="t" href={`/term?t=${q(o.term)}`}>{o.term}</a></td>
              <td class="n">{fmt(o.users)}</td><td class="n">{at(o, 7)}</td><td class="n">{at(o, 30)}</td><td class="n">{at(o, 90)}</td><td class="n" title={o.now_day}>{fmt(o.now)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
  );
}
