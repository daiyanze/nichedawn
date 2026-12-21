/**
 * Store activity (/store): three boards of the whole store, each a table. New: extensions that joined
 * the store's list. Left: ones that went missing from it. Rising: ones whose latest user count is above
 * the one before. The board, its window and its order live in the address (?b=, ?d=, ?s=).
 */
import { BOARD, type Board, type BoardKind, type GoneRow, type NewRow, type RisingRow } from "../../src/boards";
import { dataTable, type Col } from "../components/datatable";
import { Help } from "../components/ui";
import { fmt, request, show, title } from "../lib/site";
import { ItemName, Mono } from "../components/extension";

const TABS: [BoardKind, string][] = [["new", "New listings"], ["gone", "Left the store"], ["rising", "Rising"]];
const WINDOW: Record<number, string> = { 1: "Latest scan", 7: "7 days", 30: "30 days", 90: "90 days" };
const SORTS: [string, string][] = [["gain", "Most users gained"], ["rate", "Fastest growth"]];

type Row = NewRow & GoneRow & RisingRow;

export default async function storePage() {
  const p = new URLSearchParams(location.search);
  const kind = (TABS.find(([k]) => k === p.get("b"))?.[0] ?? "new") as BoardKind;
  const days = BOARD.windows.includes(Number(p.get("d"))) ? Number(p.get("d")) : 7;
  const sort = p.get("s") === "rate" ? "rate" : "gain";
  // another window or order of the same board keeps the table's sorting and filters; another board starts afresh
  const href = (o: { b?: string; d?: number; s?: string }) => {
    const b = o.b ?? kind, u = new URLSearchParams({ b });
    if (b === "rising") u.set("s", o.s ?? sort);
    else u.set("d", String(o.d ?? days));
    if (b === kind) for (const [k, v] of new URLSearchParams(location.search)) if (k.startsWith("f.") || k === "order" || k === "dir") u.set(k, v);
    return `/store?${u}`;
  };
  const Pill = ({ to, label, on }: { to: string; label: string; on: boolean }) => (
    <a class={{ btn: true, pill: true, on }} href={to} aria-current={on ? "true" : undefined}>{label}</a>
  );
  // drawn again after each load: the links carry the table's sorting and filters
  const Pills = () => (
    <>
      <span class="fgroup">{TABS.map(([k, n]) => <Pill to={href({ b: k })} label={n} on={k === kind} />)}</span>
      <span class="fgroup" style="margin-left:.9rem">
        {kind === "rising"
          ? SORTS.map(([k, n]) => <Pill to={href({ s: k })} label={n} on={k === sort} />)
          : BOARD.windows.map((d) => <Pill to={href({ d })} label={WINDOW[d]} on={d === days} />)}
      </span>
    </>
  );
  title("Store activity");
  const pills = <span id="sp" style="display:contents"><Pills /></span> as HTMLElement;
  const count = <span class="meta right" id="sn"></span> as HTMLElement;
  const out = <div id="sb" aria-live="polite" style="margin-top:12px"><p class="loading">Loading…</p></div> as HTMLElement;
  show(
    <h1>
      Store activity
      <Help>
        The whole store, not only the checked terms. <b>New listings</b>: extensions that joined the store's public list; some were made earlier and only now listed, so the launch date is shown. The 90-day window goes by launch date and leaves out ones that have left.
        {" "}<b>Left the store</b>: extensions missing from the list; only ones the scan had read have a name to show.
        {" "}<b>Rising</b>: the latest user count against the one before it, for extensions read in the last {BOARD.risingDays} days. The scan reads a recent extension about weekly and any other about monthly, so compare the gain a day, not the gain. Fastest growth counts extensions that had {BOARD.rateFloor}+ users. Click a column to sort by it; the boxes under the heads filter the rows.
      </Help>
    </h1>,
    <div class="frow">{pills}{count}</div>,
    out,
  );
  const users = (n: number | null) => (n === null ? "" : n.toLocaleString("en-US"));
  const C: Record<string, Col<Row>> = {
    name: { key: "name", label: "extension", type: "text", cell: (x) => <ItemName x={x} /> },
    users: { key: "users", label: "users", type: "num", num: true, cell: (x) => users(x.users) },
    category: { key: "category", label: "category", type: "cat", cell: (x) => <span translate="no">{x.category ?? ""}</span> },
    created: { key: "created", label: "launched", type: "date", cell: (x) => <Mono v={x.created} /> },
    // the less asked-for dates sort but have no filter, so the table keeps room for the names
    updated: { key: "updated", label: "updated", cell: (x) => <Mono v={x.updated} /> },
    read: { key: "read", label: "read on", cell: (x) => <Mono v={x.read} /> },
  };
  const cols: Col<Row>[] = kind === "new"
    ? [C.name, C.users, C.category, C.created, { key: "day", label: "listed", type: "date", cell: (x) => <Mono v={x.day} /> }, C.read]
    : kind === "gone"
      ? [C.name, C.users, C.category, C.created, C.updated, C.read, { key: "day", label: "missing since", type: "date", cell: (x) => <Mono v={x.day} /> }]
      : [C.name, C.users,
        { key: "gain", label: "gained", type: "num", num: true, cell: (x) => `+${users(x.gain)}` },
        { key: "growth", label: "growth", type: "num", num: true, cell: (x) => (x.growth === null ? "" : `+${fmt(Math.round(x.growth))}%`) },
        { key: "pace", label: "a day", type: "num", num: true, cell: (x) => `+${fmt(x.pace)}` },
        { key: "day", label: "between", type: "date", cell: (x) => <Mono v={`${x.before_day} → ${x.day}`} /> }, C.created];
  const base = `/api/board?kind=${kind}&${kind === "rising" ? `sort=${sort}` : `days=${days}`}`;
  let first: Board<Row> | null = null;
  try {
    const table = dataTable<Row>(out, {
      cols,
      order: kind === "rising" ? (sort === "rate" ? "growth" : "gain") : "users",
      dir: "desc",
      empty: "No extension passes these filters.",
      async load(v, size) {
        const q = new URLSearchParams({ order: v.order, dir: v.dir, page: String(v.page), size: String(size) });
        for (const [k, x] of Object.entries(v.filter)) q.set(`f.${k}`, x);
        const r = await request(`${base}&${q}`);
        const b = (await r.json().catch(() => ({}))) as Board<Row> & { error?: string };
        if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
        first ??= b;
        return { rows: b.rows, matched: b.matched, page: b.page, facets: b.facets };
      },
      loaded(pg, filtered) {
        pills.replaceChildren(<Pills />);
        const total = first!.total;
        count.textContent = filtered ? `${fmt(pg.matched)} of ${fmt(total)} match` : total > first!.all ? `${fmt(first!.all)} of ${fmt(total)} have a name` : `${fmt(total)} in all`;
      },
    });
    await table.ready;
    const b = first as Board<Row> | null;
    if (!b?.latest) return void out.replaceChildren(<p class="meta">No finished scan yet.</p>);
    if (!b.all) {
      count.textContent = b.total ? `${fmt(b.total)} in all` : "";
      out.replaceChildren(
        <p class="meta">
          {kind === "rising" ? "No extension has two readings close enough to compare yet."
            : kind === "gone" && b.total ? `${fmt(b.total)} left the list from ${b.from} to ${b.latest}, none of which the scan had read.`
            : `Nothing from ${b.from} to ${b.latest}.`}
        </p>,
      );
    }
  } catch (e) {
    out.replaceChildren(<p class="err">{(e as Error).message}</p>);
  }
}
