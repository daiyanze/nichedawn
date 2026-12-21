/** /items: every extension the scan has read, as one table, or the ones whose name holds ?q=. */
import type { AllRow, Board } from "../../src/boards";
import type { ItemHit } from "../../src/items";
import { dataTable, type Col } from "../components/datatable";
import { Help, Stars } from "../components/ui";
import { fmt, q, show, title } from "../lib/site";
import { HitTable, ItemName, Mono, ask } from "../components/extension";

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
];

/** The table of every extension the scan has read, drawn into `out`; `count` says how many match. */
async function allTable(out: HTMLElement, count: HTMLElement) {
  let first: Board<AllRow> | null = null;
  // ?at=<id>&rank=<n>: opened from an extension's rank, at its page of the list, its row marked
  const sp = new URLSearchParams(location.search), at = sp.get("at"), rank = Number(sp.get("rank"));
  try {
    await dataTable<AllRow>(out, {
      cols: ALL_COLS,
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
    if (!first || !(first as Board<AllRow>).total) out.replaceChildren(<p class="meta">The scan has not read any extension yet.</p>);
  } catch (e) {
    out.replaceChildren(<p class="err">{(e as Error).message}</p>);
  }
}

/**
 * /items: every extension the scan has read, as one table to sort and filter (the view lives in the address),
 * and a box for an id, a store address or the words of a name (?q=), which answers with the biggest matches.
 */
export default async function itemsPage() {
  const q0 = new URLSearchParams(location.search).get("q") ?? "";
  title("Extensions");
  const input = <input type="search" id="xq" name="q" maxlength="80" placeholder="claude export" required value={q0} style="flex:1;min-width:12rem" /> as HTMLInputElement;
  const count = <span class="meta right" id="xn"></span> as HTMLElement;
  const out = <div id="xr" aria-live="polite"></div> as HTMLElement;
  const submit = (e: Event) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    history.replaceState(null, "", `/items?q=${q(text)}`);
    void run(text);
  };
  show(
    <h1>Extensions<Help>Every extension the scan has read, the biggest first. Click a column to sort by it; the boxes under the column names filter: words of a name, a smallest and a largest number, or days (2026, 2026-12 or 2026-12-05). One launched in the last 90 days is read again about once a week, any other about once a month, so a number here can be that old: <b>read on</b> says when.</Help></h1>,
    <form class="fbar" id="xf" onSubmit={submit}>
      <label for="xq">Name, id or store address</label>{input}<button type="submit">Search</button>{count}
    </form>,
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
        <p class="meta"><a href="/items">Every extension, to sort and filter</a></p>,
      );
    } catch (e) {
      out.replaceChildren(<p class="err">{(e as Error).message}</p>);
    }
  }
  if (q0.trim()) await run(q0.trim());
  else await allTable(out, count);
}
