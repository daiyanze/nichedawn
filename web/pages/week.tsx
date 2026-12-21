/** /week: the week in one page: new terms, leaders heating up and openings. */
import type { Weekly } from "../../src/weekly";
import type { Child } from "../../lean";
import { AlertChip } from "../components/alerts";
import { plural } from "../components/ui";
import { fmt, load, q, show, title } from "../lib/site";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/data/weekly.json"];

const Term = ({ t }: { t: string }) => <a class="t" href={`/term?t=${q(t)}`}>{t}</a>;

/** A table, or the line that says it is empty. */
const Table = ({ head, rows, none }: { head: string[]; rows: Child[]; none: string }) =>
  rows.length ? (
    <div class="card scroll">
      <table>
        <thead><tr>{head.map((h) => (h.startsWith("#") ? <th class="n">{h.slice(1)}</th> : <th>{h}</th>))}</tr></thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  ) : (
    <div class="card"><p class="meta">{none}</p></div>
  );

export default async function weekPage() {
  const w = await load<Weekly | null>("/data/weekly.json").catch(() => null);
  title("This week");
  if (!w) return show(<h1>This week</h1>, <p class="meta">No finished scan yet.</p>);
  const tiles: [string | number, string][] = [
    [fmt(w.new_extensions), "new extensions"], [fmt(w.delisted), "left the store"],
    [w.terms.length, "terms to build now or watch"], [w.openings.length, "openings"],
  ];
  show(
    <h1>This week</h1>,
    <p class="sub">{w.from} to {w.to}, from {w.days} {plural(w.days, "scan")}</p>,
    <div class="tiles">{tiles.map(([v, l]) => <div class="tile"><div class="v">{v}</div><div class="l">{l}</div></div>)}</div>,
    <h2>New terms</h2>,
    <Table head={["day", "verdict", "term", "#score", "why"]} none="No new term to build now or watch this week."
      rows={w.terms.map((a) => (
        <tr><td class="mono">{a.day}</td><td><AlertChip kind={a.kind} /></td><td><Term t={a.term} /></td><td class="n">{a.score ?? ""}</td><td>{a.text}</td></tr>
      ))} />,
    <h2>Heating up</h2>,
    <Table head={["term", "#leader users, start", "#now", "#gain", "#days checked"]} none="No leader gained users this week."
      rows={w.heating.map((h) => (
        <tr><td><Term t={h.term} /></td><td class="n">{fmt(h.from)}</td><td class="n">{fmt(h.to)}</td><td class="n">+{fmt(h.gain)}</td><td class="n">{h.days}</td></tr>
      ))} />,
    <h2>Openings</h2>,
    <Table head={["day", "signal", "term", "what happened"]} none="No opening this week."
      rows={w.openings.map((a) => (
        <tr><td class="mono">{a.day}</td><td><AlertChip kind={a.kind} /></td><td>{a.term ? <Term t={a.term} /> : ""}</td><td>{a.text}</td></tr>
      ))} />,
  );
}
