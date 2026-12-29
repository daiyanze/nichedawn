/**
 * /week: the week in one page, one topic at a time: the new terms the scan called Build now or Watch, the
 * leaders that gained users, and the openings. Each topic is a data table with paging, sorting and a filter
 * under each column, whose pages the Worker gives (src/lists.ts). The tab last opened is kept, and ?view= opens one directly.
 */
import type { Alert } from "../../src/alerts";
import type { Heat, Topic, WeekAnswer } from "../../src/lists";
import { effect, setQuery, signal, untrack } from "../../lean";
import { ALERT_CHIP, AlertChip } from "../components/alerts";
import { askRows, dataTable, type Col } from "../components/datatable";
import { Facts, plural } from "../components/ui";
import { ago, fmt, kept, q, show, title } from "../lib/site";

type View = Topic;
const VIEWS: View[] = ["terms", "heating", "openings"];
const NAMES: Record<View, string> = { terms: "New terms", heating: "Heating up", openings: "Openings" };

const TermLink = ({ t }: { t: string }) => <a class="t" href={`/term?t=${q(t)}`}>{t}</a>;

export default async function weekPage() {
  title("This week");
  show(<h1>This week</h1>, <p class="loading">Loading…</p>);
  const alertCols = (kindLabel: string, textLabel: string): Col<Alert>[] => [
    { key: "day", label: "day", type: "date", range: [ago(8), ago(0)], cell: (a) => <span class="mono nw">{a.day}</span> },
    { key: "kind", label: kindLabel, type: "cat", choice: (v) => ALERT_CHIP[v as Alert["kind"]]?.[1] ?? v, cell: (a) => <AlertChip kind={a.kind} /> },
    { key: "term", label: "term", type: "text", cell: (a) => (a.term ? <TermLink t={a.term} /> : "") },
    ...(kindLabel === "verdict" ? [{ key: "score", label: "score", type: "num", num: true, cell: (a: Alert) => <>{a.score ?? ""}</> } as Col<Alert>] : []),
    { key: "text", label: textLabel, type: "text", sort: false, cell: (a) => <span class="said">{a.text}</span> },
  ];
  const heatCols: Col<Heat>[] = [
    { key: "term", label: "term", type: "text", cell: (h) => <TermLink t={h.term} /> },
    { key: "from", label: "leader users, start", type: "num", num: true, cell: (h) => <>{fmt(h.from)}</> },
    { key: "to", label: "now", type: "num", num: true, cell: (h) => <>{fmt(h.to)}</> },
    { key: "gain", label: "gain", type: "num", num: true, cell: (h) => <>+{fmt(h.gain)}</> },
    { key: "days", label: "days checked", type: "num", num: true, cell: (h) => <>{h.days}</> },
  ];

  /** What every answer says of the week, whichever topic it is about. */
  let w!: WeekAnswer;
  const table = (v: View) => {
    const host = <div class="homeview"></div> as HTMLElement, load = askRows<never, WeekAnswer & { rows: never[] }>(`/api/week?topic=${v}`, (a) => { w = a ?? w; });
    const ready = v === "heating" ? dataTable<Heat>(host, { cls: "wkheat", cols: heatCols, order: "gain", dir: "desc", empty: "No term passes these filters.", load }).ready
      : dataTable<Alert>(host, { cls: "wkday", cols: v === "terms" ? alertCols("verdict", "why") : alertCols("signal", "what happened"), order: "day", dir: "desc", empty: v === "terms" ? "No term passes these filters." : "No opening passes these filters.", load }).ready;
    return { host, ready };
  };
  const NONE: Record<View, string> = { terms: "No new term to build now or watch this week.", heating: "No leader gained users this week.", openings: "No opening this week." };

  const want = new URLSearchParams(location.search).get("view") ?? kept.get("weekview") ?? "";
  const view = signal<View>((VIEWS as string[]).includes(want) ? (want as View) : "terms");
  effect(() => kept.set("weekview", view.value));
  // another tab is another table: its sorting, page and filters start afresh, and the address names the tab
  const open = (v: View) => {
    if (v === view.value) return;
    setQuery({ view: v });
    view.value = v;
  };
  const Tab = ({ v }: { v: View }) => (
    <button type="button" role="tab" aria-pressed={() => String(view.value === v)} aria-selected={() => String(view.value === v)} onClick={() => open(v)}>
      {NAMES[v]} <span class="meta">{fmt(w.counts[v])}</span>
    </button>
  );

  const first = table(view.peek());
  try {
    await first.ready;
  } catch (e) {
    return show(<h1>This week</h1>, w ? <p class="err">{(e as Error).message}</p> : <p class="meta">No finished scan yet.</p>);
  }
  let host: HTMLElement | null = first.host;
  show(
    <h1>This week</h1>,
    <p class="sub"><Facts>{[`${w.from} to ${w.to}, from ${w.days} ${plural(w.days, "scan")}`, `${fmt(w.new_extensions)} new extensions`, `${fmt(w.delisted)} left the store`]}</Facts></p>,
    <section class="home">
      <div class="seg tabrow" role="tablist" aria-label="Topic">{VIEWS.map((v) => <Tab v={v} />)}</div>
      {() => {
        const v = view.value;
        if (!w.counts[v]) return <p class="meta note">{NONE[v]}</p>;
        // the table keeps its own state; nothing it reads should redraw the tab
        const shown = host ?? untrack(() => table(v).host);
        host = null;
        return shown;
      }}
    </section>,
  );
}
