/** /replay: the term finder run on the past year from the store as it is today. */
import { On } from "../components/on";
import type { Replay, ReplayRow } from "../../src/replay";
import { dataTable, localRows, type Col } from "../components/datatable";
import type { Child } from "../../lean";
import { Help, Icon, plural } from "../components/ui";
import { fmt, load, q, show, title } from "../lib/site";
import { band, pct } from "../components/payoff";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/data/index/replay.json"];

/**
 * /replay: the term finder run on the past year from the store as it is today. The page says so in its first
 * line and keeps the rest of the caveats behind the "?", so it is never read as the track record.
 */
export default async function replayPage() {
  const y = await load<Replay | null>("/data/index/replay.json").catch(() => null);
  title("Replay");
  const Head = ({ from, to }: { from: string; to: string }) => (
    <>
      <div class="phead"><h1>Replay<Help><ReplayHelp /></Help></h1></div>
      <p class="sub rsub">
        The term finder rerun weekly {from ? <>from <span class="mono">{from}</span> to <span class="mono">{to}</span></> : "on the past year"} with today’s users<On f="record">, not the <a href="/record">Track record</a></On>
      </p>
    </>
  );
  if (!y || !y.rows.length) return show(<Head from="" to="" />, <p class="meta">The replay has not run yet: it needs the store-wide backfill</p>);
  const Stat = ({ l, children }: { l: string; children?: Child }) => <div><dt>{l}</dt><dd class="mono">{children}</dd></div>;
  const table = <div id="rt" class="rtable"></div> as HTMLElement;
  show(
    <Head from={y.from} to={y.to} />,
    <dl class="rstats">
      <Stat l="terms found">{fmt(y.terms)}</Stat>
      <Stat l="with an extension at 1,000+ today">{fmt(y.leaders.k1)} <span>{pct(y.leaders.k1, y.leaders.n)}</span></Stat>
      <Stat l="at 10,000+">{fmt(y.leaders.k10)} <span>{pct(y.leaders.k10, y.leaders.n)}</span></Stat>
    </dl>,
    <h2>Who reached 1,000 users</h2>,
    <ReachBars y={y} />,
    <h2>Every term found</h2>,
    table,
  );
  const cols: Col<ReplayRow>[] = [
    { key: "day", label: "found", type: "date", range: [y.from, y.to], value: (o) => o.day, cell: (o) => <span class="mono nw">{o.day}</span> },
    { key: "term", label: "term", type: "text", value: (o) => o.term, cell: (o) => <a class="t nw" href={`/items?q=${q(o.term)}`} translate="no">{o.term}</a> },
    { key: "then", label: "extensions then", type: "num", num: true, value: (o) => o.then, cell: (o) => fmt(o.then) },
    { key: "after", label: "launched after", type: "num", num: true, value: (o) => o.after, cell: (o) => fmt(o.after) },
    { key: "name", label: "biggest today", type: "text", value: (o) => o.name, cell: (o) => <span class="rname" translate="no" title={o.name}><Icon id={o.id} /><a href={`/item?id=${q(o.id)}`}>{o.name}</a></span> },
    { key: "users", label: "users", type: "num", num: true, value: (o) => o.users, cell: (o) => fmt(o.users) },
    { key: "after_users", label: "biggest launched after", type: "num", num: true, value: (o) => (o.after ? o.after_users : null), cell: (o) => (o.after ? fmt(o.after_users) : "") },
  ];
  const at = new Map(y.rows.map((o, i) => [o, i]));
  dataTable<ReplayRow>(table, {
    cols, order: "day", dir: "desc", empty: "No term passes these filters.",
    // the order the replay wrote: newest week first, then the biggest
    load: localRows(y.rows, cols, (a, b) => at.get(a)! - at.get(b)!),
  });
}

/**
 * The share of launches that reached 1,000 users, as one list of thin bars on one scale: by how late they
 * launched after a term's first extension, then the base rate. The widest bar is the only one in colour.
 */
function ReachBars({ y }: { y: Replay }) {
  const share = (k: number, n: number) => (n ? k / n : 0);
  const bands = y.payoff.bands.map((b) => ({ label: band(b), k: b.k1, n: b.n, extra: b.n ? `median ${fmt(b.median_users)} ${plural(b.median_users, "user")}` : "" }));
  const base = [
    { label: "launched after the term was found", k: y.late.k1, n: y.late.n, extra: `${pct(y.late.k10, y.late.n)} at 10,000+` },
    { label: "all of the same categories and months", k: y.base.k1, n: y.base.n, extra: `${pct(y.base.k10, y.base.n)} at 10,000+` },
  ];
  const top = Math.max(...[...bands, ...base].map((r) => share(r.k, r.n)), 0.0001);
  const lead = bands.reduce((a, b) => (share(b.k, b.n) > share(a.k, a.n) ? b : a), bands[0]);
  const Row = ({ r }: { r: (typeof base)[number] }) => (
    <tr class={r === lead ? "rtop" : undefined}>
      <td>{r.label}</td><td class="rbar"><i style={`width:${(100 * share(r.k, r.n)) / top}%`}></i></td>
      <td class="n mono">{pct(r.k, r.n)}</td><td class="n meta">{fmt(r.k)} of {fmt(r.n)}</td><td class="n meta">{r.extra}</td>
    </tr>
  );
  const Group = ({ t }: { t: string }) => <tr class="rgrp"><th colspan="5">{t}</th></tr>;
  return (
    <div class="rbars-wrap">
      <table class="rbars">
        <tbody>
          <Group t="by days after the first extension of the term" />
          {bands.map((r) => <Row r={r} />)}
          <Group t="base rate" />
          {base.map((r) => <Row r={r} />)}
        </tbody>
      </table>
    </div>
  );
}

const ReplayHelp = () => (
  <>
    <p>Each week of the past year, the term finder is run again on the extensions in the store today, by their launch dates. Nothing here was called at the time.</p>
    <p><b>No past user counts.</b> Only today’s are known, so the verdict, which needs a leader’s pace at the time, is not replayed.</p>
    <p><b>Extensions that left the store are missing.</b> Most failures were taken down, so the shares that reached 1,000 here are higher than they were.</p>
    <p><b>Base rates:</b> when the two lines are close, a new term on its own says little about how a launch will do.</p>
  </>
);
