/**
 * /signals: warning signs on extensions with 10,000+ users, one kind at a time: losing users, new permissions or
 * sites, a new publisher name, a falling rating, a year without an update, still on Manifest V2. These often come
 * before a big extension is sold, pulled or left behind, which is when a place in the store opens up. The Worker gives a page of them (src/lists.ts).
 */
import { lateSays } from "../../src/reread";
import { categoryName } from "../lib/names";
import { reread } from "../lib/reread";
import type { SignalsAnswer } from "../../src/lists";
import type { Signal, SignalKind } from "../../src/signals";
import { SIGNAL } from "../../src/signals";
import { effect, setQuery, signal, untrack } from "../../lean";
import { askRows, dataTable, type Col } from "../components/datatable";
import { Help, Icon } from "../components/ui";
import { storePage } from "../lib/links";
import { fmt, kept, show, title } from "../lib/site";

const VIEWS: SignalKind[] = ["drop", "perms", "owner", "rating", "stale", "mv2"];
const NAMES: Record<SignalKind, string> = {
  drop: "Losing users", perms: "New permissions", owner: "New publisher name", rating: "Falling rating", stale: "No update in a year", mv2: "Still Manifest V2",
};
const NONE: Record<SignalKind, string> = {
  drop: "None yet. A drop is compared over 14 days or more, so it needs two readings that far apart.",
  perms: "None yet. Permissions are compared between two readings of the same extension's page, kept since 2026-12-22.",
  owner: "None yet. The publisher's name is compared between two readings of the same page, kept since 2026-12-22.",
  rating: "None yet. A rating is compared over 14 days or more, kept since 2026-12-22.",
  stale: "None.",
  mv2: "None yet. The manifest version comes from the detail pages read since 2026-12-22.",
};
const WHY: Record<SignalKind, string> = {
  drop: `Lost ${SIGNAL.dropShare * 100}% or more of its users over ${SIGNAL.spanDays} days or more, seen in the last ${SIGNAL.recentDays} days.`,
  perms: `Asked for permissions or sites it did not have before, in the last ${SIGNAL.recentDays} days. A new owner often does this.`,
  owner: `The publisher's name on the store page changed in the last ${SIGNAL.recentDays} days. Extensions change hands this way.`,
  rating: `The rating fell by ${SIGNAL.ratingFall} or more over ${SIGNAL.spanDays} days or more, with ${SIGNAL.minRatings}+ ratings. Read their reviews first: something went wrong lately.`,
  stale: `No update for ${SIGNAL.staleDays} days or more. Its users may be waiting for a better one.`,
  mv2: "Chrome no longer runs Manifest V2 extensions, so their users need a replacement.",
};

const Name = ({ r }: { r: Signal }) => <a class="t" href={`/item?id=${r.id}`}><Icon id={r.id} px={16} /> <span translate="no">{r.name}</span></a>;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export default function signalsPage() {
  title("Warning signs");
  // the day the signs are as of, once the first page is here
  const day0 = { today: "" };
  const base: Col<Signal>[] = [
    { key: "name", label: "extension", type: "text", cell: (s) => <Name r={s} /> },
    { key: "users", label: "users", type: "num", num: true, cell: (s) => <>{fmt(s.users)}</> },
  ];
  const day = (label: string): Col<Signal> => ({ key: "day", label, type: "date", cell: (s) => <span class="mono nw">{s.day ?? ""}</span> });
  const cat: Col<Signal> = { key: "category", label: "category", type: "text", cell: (s) => <span class="meta">{categoryName(s.category)}</span> };
  const num = (v: unknown) => Number(v ?? 0);
  const COLS: Record<SignalKind, Col<Signal>[]> = {
    drop: [...base,
      { key: "before", label: "before", type: "num", num: true, cell: (s) => <>{fmt(num(s.before))}</> },
      { key: "lost", label: "lost", type: "num", num: true, cell: (s) => <>−{fmt(num(s.before) - num(s.after))} ({Math.round((1 - num(s.after) / num(s.before)) * 100)}%)</> },
      day("seen on"), cat],
    perms: [...base,
      { key: "before", label: "kind", type: "cat", cell: (s) => <>{String(s.before)}</> },
      { key: "after", label: "added", type: "text", sort: false, cell: (s) => <span class="mono">{String(s.after)}</span> },
      day("seen on"), cat],
    owner: [...base,
      { key: "before", label: "was", type: "text", cell: (s) => <span translate="no">{String(s.before ?? "")}</span> },
      { key: "after", label: "now", type: "text", cell: (s) => <span translate="no">{String(s.after ?? "")}</span> },
      day("seen on"), cat],
    rating: [base[0],
      { key: "id", label: "reviews", sort: false, cell: (s) => <a class="btn nw" href={`${storePage(s.id)}/reviews`}>Read bad reviews</a> },
      base[1],
      { key: "before", label: "was", type: "num", num: true, cell: (s) => <>{num(s.before).toFixed(1)}</> },
      { key: "after", label: "now", type: "num", num: true, cell: (s) => <>{num(s.after).toFixed(1)}</> },
      { key: "fell", label: "fell by", type: "num", num: true, cell: (s) => <>{(num(s.before) - num(s.after)).toFixed(1)}</> },
      day("seen on"), cat],
    stale: [...base, day("last update"),
      { key: "age", label: "days since", type: "num", num: true, cell: (s) => <>{s.day ? fmt(days(s.day, day0.today)) : ""}</> },
      cat],
    mv2: [...base, day("read on"), cat],
  };

  const want = new URLSearchParams(location.search).get("view") ?? kept.get("signalview") ?? "";
  const view = signal<SignalKind>((VIEWS as string[]).includes(want) ? (want as SignalKind) : "drop");
  effect(() => kept.set("signalview", view.value));
  /** How many extensions show each sign: every page says so. */
  const counts = signal<SignalsAnswer["counts"] | null>(null);
  const open = (v: SignalKind) => {
    if (v === view.value) return;
    setQuery({ view: v });
    view.value = v;
  };
  const Tab = ({ v }: { v: SignalKind }) => (
    <button type="button" role="tab" aria-pressed={() => String(view.value === v)} aria-selected={() => String(view.value === v)} onClick={() => open(v)}>
      {NAMES[v]} <span class="meta">{() => (counts.value ? fmt(counts.value[v]) : "")}</span>
    </button>
  );
  show(
    <h1>Warning signs<Help>Extensions with {fmt(SIGNAL.minUsers)}+ users that show a sign of trouble. These often come before an extension is sold, pulled or left behind, which is when its users look for another one. Counts are what the store shows. <span>{lateSays(reread())}</span></Help></h1>,
    <section class="home">
      <div class="seg tabrow" role="tablist" aria-label="Sign">{VIEWS.map((v) => <Tab v={v} />)}</div>
      {() => {
        const v = view.value;
        const note = <p class="meta note">{WHY[v]}</p>, none = () => <p class="meta note">{NONE[v]}</p>;
        // known to be empty: not asked for, since asking is a use
        if (untrack(() => counts.value?.[v]) === 0) return <>{note}{none()}</>;
        const host = <div class="homeview"></div> as HTMLElement;
        untrack(() => dataTable<Signal>(host, {
          cols: COLS[v], order: v === "rating" ? "fell" : "users", dir: "desc", empty: "Nothing passes these filters.",
          load: askRows<Signal, SignalsAnswer>(`/api/signals?kind=${v}`, (a) => { day0.today = a.day; counts.value = a.counts; }),
        }).ready).then(() => { if (!counts.peek()?.[v]) host.replaceChildren(none()); }, (e) => { if ((e as Error).name !== "AbortError") host.replaceChildren(<p class="err">{(e as Error).message}</p>); });
        return <>{note}{host}</>;
      }}
    </section>,
  );
}
