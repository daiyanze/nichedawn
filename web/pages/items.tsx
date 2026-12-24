/**
 * /items: every extension, on four tabs. All: every extension the scan has read, as one table, or the ones whose
 * name holds ?q=. New listings, Left the store and Rising (?b=new|gone|rising): the store's changes over a window
 * (?d=) or by an order (?s=), each a table. The old /store address comes here (pages/store.tsx).
 */
import { On } from "../components/on";
import { stopped } from "../lib/stopped";
import { BOARD, type AllRow, type Board, type BoardKind, type GoneRow, type NewRow, type RisingRow } from "../../src/boards";
import { COMPARE_MAX } from "../../src/compare";
import type { ItemHit } from "../../src/items";
import { onCleanup, setQuery, signal } from "../../lean";
import { dataTable, type Col } from "../components/datatable";
import { Help, Stars } from "../components/ui";
import { fmt, q, request, show, title } from "../lib/site";
import { IAP, Iap, IAP_NOTE, type IapWord } from "../components/iap";
import { HitTable, ItemName, Mono, ask } from "../components/extension";
import { countSeen, SponsorLine } from "../components/sponsor";
import { lang } from "../shell/i18n";
import { sponsors } from "../shell/sponsor";

type Tab = "all" | BoardKind;
const TABS: [Tab, string][] = [["all", "All"], ["new", "New listings"], ["gone", "Left the store"], ["rising", "Rising"]];
const WINDOW: Record<number, string> = { 1: "Latest scan", 7: "7 days", 30: "30 days", 90: "90 days" };
const SORTS: [string, string][] = [["gain", "Most users gained"], ["rate", "Fastest growth"]];

type Row = NewRow & GoneRow & RisingRow;

/** The whole list as a table: every column sorts, and most filter (words, a range, a choice). */
const ALL_COLS: Col<AllRow>[] = [
  { key: "name", label: "extension", type: "text", cell: (x) => <ItemName x={x} /> },
  { key: "users", label: "users", type: "num", num: true, cell: (x) => (x.users === null ? "" : x.users.toLocaleString("en-US")) },
  { key: "rating", label: "rating", type: "num", num: true, cell: (x) => (x.rating && x.ratings ? <Stars v={x.rating} /> : "") },
  { key: "ratings", label: "ratings", type: "num", num: true, cell: (x) => (x.ratings ? fmt(x.ratings) : "") },
  { key: "category", label: "category", type: "cat", cell: (x) => <span translate="no">{x.category ?? ""}</span> },
  { key: "created", label: "launched", type: "date", cell: (x) => <Mono v={x.created} /> },
  { key: "updated", label: "updated", type: "date", cell: (x) => <Mono v={x.updated} /> },
  { key: "read", label: "read on", cell: (x) => <Mono v={x.read} /> },
  { key: "gone", label: "missing since", type: "date", cell: (x) => <Mono v={x.gone} /> },
  // an answer kept from before this column has none
  { key: "iap", label: "in-app purchases", type: "cat", choice: (v) => IAP[v as IapWord] ?? v, cell: (x) => <Iap v={x.iap} /> },
];

/** Over the first row of these tables: who sponsors them, once the rows are there. */
function sponsorRow() {
  const top = signal<Node | null>(null);
  let stop = () => {}, left = false;
  onCleanup(() => { left = true; stop(); });
  return {
    top,
    show: () => void sponsors().then(({ shown: { table: w } }) => {
      if (!w || left) return;
      const line = <SponsorLine w={w} l={lang} /> as HTMLElement;
      top.value = line;
      stop = countSeen(line, w.id, "table");
    }),
  };
}

/** The table of every extension the scan has read, drawn into `out`; `count` says how many match. */
async function allTable(out: HTMLElement, count: HTMLElement) {
  let first: Board<AllRow> | null = null;
  const sponsor = sponsorRow();
  // ?at=<id>&rank=<n>: opened from an extension's rank, at its page of the list, its row marked
  const sp = new URLSearchParams(location.search), at = sp.get("at"), rank = Number(sp.get("rank"));
  try {
    await dataTable<AllRow>(out, {
      cols: ALL_COLS,
      top: sponsor.top,
      order: "users",
      dir: "desc",
      ...(at && rank > 0 ? { startAt: rank - 1, mark: (x: AllRow) => x.id === at } : {}),
      empty: "No extension passes these filters.",
      async load(v, size) {
        const p = new URLSearchParams({ kind: "all", order: v.order, dir: v.dir, page: String(v.page), size: String(size) });
        for (const [k, x] of Object.entries(v.filter)) p.set(`f.${k}`, x);
        const b = await ask<Board<AllRow>>(`/api/board?${p}`);
        first ??= b;
        return { rows: b.rows, matched: b.matched, page: b.page, facets: b.facets };
      },
      loaded(pg, filtered) {
        count.textContent = filtered ? `${fmt(pg.matched)} of ${fmt(first!.total)} match` : `${fmt(first!.total)} in all`;
      },
    }).ready;
    sponsor.show();
    if (!first || !(first as Board<AllRow>).total) out.replaceChildren(<p class="meta">The scan has not read any extension yet.</p>);
  } catch (e) {
    out.replaceChildren(<p class="err">{(e as Error).message}</p>);
  }
}

/** The view in an address: the tab, the window of New and Left, the order of Rising. */
export function itemsView(p: URLSearchParams) {
  const kind = (TABS.find(([k]) => k === p.get("b"))?.[0] ?? "all") as Tab;
  const days = BOARD.windows.includes(Number(p.get("d"))) ? Number(p.get("d")) : 7;
  const sort = p.get("s") === "rate" ? "rate" : "gain";
  return { kind, days, sort };
}

export default async function itemsPage() {
  const p = new URLSearchParams(location.search);
  // the tabs and their tables are one feature, the box that finds by name another
  const lists = !stopped("lists"), search = !stopped("search"), { days, sort, ...at } = itemsView(p), kind = lists ? at.kind : "all";
  title("Extensions");
  // another window or order of the same tab keeps the table's sorting and filters; another tab starts afresh
  const href = (o: { b?: Tab; d?: number; s?: string }) => {
    const b = o.b ?? kind;
    if (b === "all") return "/items";
    const u = new URLSearchParams({ b });
    if (b === "rising") u.set("s", o.s ?? sort);
    else u.set("d", String(o.d ?? days));
    if (b === kind) for (const [k, v] of new URLSearchParams(location.search)) if (k.startsWith("f.") || k === "order" || k === "dir") u.set(k, v);
    return `/items?${u}`;
  };
  const Pill = ({ to, label, on }: { to: string; label: string; on: boolean }) => (
    <a class={{ btn: true, pill: true, on }} href={to} aria-current={on ? "true" : undefined}>{label}</a>
  );
  // the tabs come first and never move; the window (or order) of a board follows them. Drawn again after each
  // load: the links carry the table's sorting and filters
  const Pills = () => (
    <>
      <span class="fgroup">{TABS.map(([k, n]) => <Pill to={href({ b: k })} label={n} on={k === kind} />)}</span>
      {kind === "all" ? null : (
        <span class="fgroup" style="margin-left:.9rem">
          {kind === "rising"
            ? SORTS.map(([k, n]) => <Pill to={href({ s: k })} label={n} on={k === sort} />)
            : BOARD.windows.map((d) => <Pill to={href({ d })} label={WINDOW[d]} on={d === days} />)}
        </span>
      )}
    </>
  );
  const pills = <span id="sp" style="display:contents"><Pills /></span> as HTMLElement;
  const count = <span class="meta right" id="sn"></span> as HTMLElement;
  const out = <div id="xr" aria-live="polite" style="margin-top:12px"><p class="loading">Loading…</p></div> as HTMLElement;
  const head = (
    <h1>
      Extensions
      {lists && search && <Help>
        <b>All</b>: every extension the scan has read, the biggest first; the box finds one by the words of its name, its id or its store address. One launched in the last 90 days is read again about once a week, any other about once a month, so a number can be that old: <b>read on</b> says when.
        {" "}<b>New listings</b>: extensions that joined the store's public list; some were made earlier and only now listed, so the launch date is shown. The 90-day window goes by launch date and leaves out ones that have left.
        {" "}<b>Left the store</b>: extensions missing from the list; only ones the scan had read have a name to show.
        {" "}<b>Rising</b>: the latest user count against the one before it, for extensions read in the last {BOARD.risingDays} days; compare the gain a day, not the gain. Fastest growth counts extensions that had {BOARD.rateFloor}+ users.
        {" "}Click a column to sort by it; the boxes under the heads filter the rows: words, a smallest and a largest number, or days (2026, 2026-12 or 2026-12-05).
        {" "}<b>In-app purchases</b>: <span>{IAP_NOTE}</span>
        <On f="compare">{" "}<span>{`Tick up to ${COMPARE_MAX} extensions to see them side by side.`}</span></On>
      </Help>}
    </h1>
  );

  if (kind !== "all") {
    show(head, <div class="frow">{pills}{count}</div>, out);
    return board(kind, days, sort, out, count, pills, Pills);
  }

  const q0 = p.get("q") ?? "";
  const input = <input type="search" id="xq" name="q" maxlength="80" placeholder="claude export" required value={q0} style="flex:1;min-width:12rem" /> as HTMLInputElement;
  const submit = (e: Event) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    setQuery({ q: text });
    void run(text);
  };
  show(
    head,
    lists && <div class="frow">{pills}</div>,
    search ? <form class="fbar" id="xf" onSubmit={submit} style="margin-top:12px">
      <label for="xq">Name, id or store address</label>{input}<button type="submit">Search</button>{count}
    </form> : <div class="frow">{count}</div>,
    out,
  );

  async function run(text: string) {
    count.textContent = "";
    out.replaceChildren(<p class="loading">Searching…</p>);
    try {
      const { items } = await ask<{ items: ItemHit[] }>(`/api/items?q=${q(text)}`);
      if (input.value.trim() !== text) return; // a newer search is on its way
      out.replaceChildren(
        items.length ? <HitTable hits={items} /> : <p class="meta">No extension the scan has read has these words in its name.</p>,
        <On f="lists"><p class="meta"><a href="/items">Every extension, to sort and filter</a></p></On>,
      );
    } catch (e) {
      out.replaceChildren(<p class="err">{(e as Error).message}</p>);
    }
  }
  if (search && q0.trim()) await run(q0.trim());
  else if (!lists) out.replaceChildren();
  else await allTable(out, count);
}

/** One board of the store's changes (New listings, Left the store, Rising) as a table read from /api/board. */
async function board(kind: BoardKind, days: number, sort: string, out: HTMLElement, count: HTMLElement, pills: HTMLElement, Pills: () => Node) {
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
  const sponsor = sponsorRow();
  try {
    const table = dataTable<Row>(out, {
      cols,
      top: sponsor.top,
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
    if (b.all) sponsor.show();
    else {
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
