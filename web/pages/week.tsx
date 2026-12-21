/**
 * /week: the week in one page, one topic at a time: the new terms the scan called Build now or Watch, the
 * leaders that gained users, and the openings. Each topic is a data table with paging, sorting and a filter
 * under each column. The tab last opened is kept, and ?view= opens one directly.
 */
import type { Alert } from "../../src/alerts";
import type { Weekly } from "../../src/weekly";
import { effect, signal, untrack } from "../../lean";
import { ALERT_CHIP, AlertChip } from "../components/alerts";
import { dataTable, localRows, type Col } from "../components/datatable";
import { Facts, plural } from "../components/ui";
import { fmt, kept, load, q, show, title } from "../lib/site";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/data/weekly.json"];

type Heat = Weekly["heating"][number];
type View = "terms" | "heating" | "openings";
const VIEWS: View[] = ["terms", "heating", "openings"];
const NAMES: Record<View, string> = { terms: "New terms", heating: "Heating up", openings: "Openings" };

const TermLink = ({ t }: { t: string }) => <a class="t" href={`/term?t=${q(t)}`}>{t}</a>;
const span = (rows: { day: string }[]): [string, string] | undefined => {
  const ds = rows.map((r) => r.day).sort();
  return ds.length ? [ds[0], ds[ds.length - 1]] : undefined;
};

export default async function weekPage() {
  const w = await load<Weekly | null>("/data/weekly.json").catch(() => null);
  title("This week");
  if (!w) return show(<h1>This week</h1>, <p class="meta">No finished scan yet.</p>);

  const alertCols = (rows: Alert[], kindLabel: string, textLabel: string): Col<Alert>[] => [
    { key: "day", label: "day", type: "date", range: span(rows), value: (a) => a.day, cell: (a) => <span class="mono nw">{a.day}</span> },
    { key: "kind", label: kindLabel, type: "cat", value: (a) => a.kind, choice: (v) => ALERT_CHIP[v as Alert["kind"]]?.[1] ?? v, cell: (a) => <AlertChip kind={a.kind} /> },
    { key: "term", label: "term", type: "text", value: (a) => a.term ?? "", cell: (a) => (a.term ? <TermLink t={a.term} /> : "") },
    ...(kindLabel === "verdict" ? [{ key: "score", label: "score", type: "num", num: true, value: (a: Alert) => a.score ?? null, cell: (a: Alert) => <>{a.score ?? ""}</> } as Col<Alert>] : []),
    { key: "text", label: textLabel, type: "text", sort: false, value: (a) => a.text, cell: (a) => <>{a.text}</> },
  ];
  const heatCols: Col<Heat>[] = [
    { key: "term", label: "term", type: "text", value: (h) => h.term, cell: (h) => <TermLink t={h.term} /> },
    { key: "from", label: "leader users, start", type: "num", num: true, value: (h) => h.from, cell: (h) => <>{fmt(h.from)}</> },
    { key: "to", label: "now", type: "num", num: true, value: (h) => h.to, cell: (h) => <>{fmt(h.to)}</> },
    { key: "gain", label: "gain", type: "num", num: true, value: (h) => h.gain, cell: (h) => <>+{fmt(h.gain)}</> },
    { key: "days", label: "days checked", type: "num", num: true, value: (h) => h.days, cell: (h) => <>{h.days}</> },
  ];

  // each list keeps the order weekly.json gives it (calls first, the biggest gains first) until a column is clicked
  const keep = <R,>(rows: R[]) => { const at = new Map(rows.map((r, i) => [r, i])); return (a: R, b: R) => at.get(a)! - at.get(b)!; };
  const TABLES: Record<View, (host: HTMLElement) => void> = {
    terms: (host) => { const cols = alertCols(w.terms, "verdict", "why"); dataTable<Alert>(host, { cols, order: "day", dir: "desc", empty: "No term passes these filters.", load: localRows(w.terms, cols, keep(w.terms)) }); },
    heating: (host) => dataTable<Heat>(host, { cols: heatCols, order: "gain", dir: "desc", empty: "No term passes these filters.", load: localRows(w.heating, heatCols, keep(w.heating)) }),
    openings: (host) => { const cols = alertCols(w.openings, "signal", "what happened"); dataTable<Alert>(host, { cols, order: "day", dir: "desc", empty: "No opening passes these filters.", load: localRows(w.openings, cols, keep(w.openings)) }); },
  };
  const NONE: Record<View, string> = { terms: "No new term to build now or watch this week.", heating: "No leader gained users this week.", openings: "No opening this week." };
  const count: Record<View, number> = { terms: w.terms.length, heating: w.heating.length, openings: w.openings.length };

  const want = new URLSearchParams(location.search).get("view") ?? kept.get("weekview") ?? "";
  const view = signal<View>((VIEWS as string[]).includes(want) ? (want as View) : "terms");
  effect(() => kept.set("weekview", view.value));
  // another tab is another table: its sorting, page and filters start afresh, and the address names the tab
  const open = (v: View) => {
    if (v === view.value) return;
    history.replaceState(history.state, "", `${location.pathname}?view=${v}${location.hash}`);
    view.value = v;
  };
  const Tab = ({ v }: { v: View }) => (
    <button type="button" role="tab" aria-pressed={() => String(view.value === v)} aria-selected={() => String(view.value === v)} onClick={() => open(v)}>
      {NAMES[v]} <span class="meta">{fmt(count[v])}</span>
    </button>
  );

  show(
    <h1>This week</h1>,
    <p class="sub"><Facts>{[`${w.from} to ${w.to}, from ${w.days} ${plural(w.days, "scan")}`, `${fmt(w.new_extensions)} new extensions`, `${fmt(w.delisted)} left the store`]}</Facts></p>,
    <section class="home">
      <div class="seg hometabs" role="tablist" aria-label="Topic">{VIEWS.map((v) => <Tab v={v} />)}</div>
      {() => {
        const v = view.value;
        if (!count[v]) return <p class="meta note">{NONE[v]}</p>;
        const host = <div class="homeview"></div> as HTMLElement;
        // the table keeps its own state; nothing it reads should redraw the tab
        untrack(() => TABLES[v](host));
        return host;
      }}
    </section>,
  );
}
