/** /devs: publishers that launched something in the last 30 days, counted over the whole store. */
import type { Dev } from "../../src/devs";
import { setQuery } from "../../lean";
import { dataTable, localRows, type Col } from "../components/datatable";
import { Chip, Help } from "../components/ui";
import { fmt, q, show, title } from "../lib/site";
import { devs } from "../lib/devs";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/data/devs.json"];

const NOTE = "Publishers that launched something in the last 30 days, counted over the whole store.";

export default async function devsPage() {
  const all = await devs();
  title("Publishers");
  // the old address for bulk launchers only
  if (new URLSearchParams(location.search).get("bulk") === "1") setQuery({ "f.bulk": "yes" });
  const shown = <span class="meta" id="dn">{fmt(all.length)} publishers, {fmt(all.filter((d) => d.bulk).length)} launching in bulk</span> as HTMLElement;
  const table = <div id="dt"></div> as HTMLElement;
  show(
    <h1>Publishers<Help>{NOTE} Only publishers with two or more extensions are listed. Bulk launches: five or more launches in 30 days with almost no users, usually generated listings. Click a column to sort by it; the boxes under the heads filter the rows.</Help></h1>,
    <div class="fbar">{shown}</div>,
    table,
  );
  if (!all.length) return void table.append(<p class="meta">None yet: publishers are recorded from the first scan after this page was added.</p>);
  // lists built before the whole store was counted carry no n or most
  const most = (d: Dev) => d.most ?? Math.max(...d.items.map((i) => i.users));
  const count = (d: Dev) => d.n ?? d.items.length;
  const newest = (d: Dev) => d.items.slice(0, 3).map((i) => i.name.slice(0, 40)).join(", ");
  const cols: Col<Dev>[] = [
    { key: "name", label: "publisher", type: "text", value: (d) => d.name || d.id, cell: (d) => <a class="t" href={`/dev?id=${q(d.id)}`}>{d.name || d.id}</a> },
    { key: "bulk", label: "", type: "cat", value: (d) => (d.bulk ? "yes" : "no"), choice: (v) => (v === "yes" ? "Bulk launches" : "Not in bulk"), cell: (d) => (d.bulk ? <Chip cls="s-suspected-spam" label="Bulk launches" /> : "") },
    { key: "recent", label: "launched in 30 days", type: "num", num: true, value: (d) => d.recent, cell: (d) => String(d.recent) },
    { key: "items", label: "in the store", type: "num", num: true, value: count, cell: (d) => fmt(count(d)) },
    { key: "users", label: "most users", type: "num", num: true, value: most, cell: (d) => fmt(most(d)) },
    { key: "newest", label: "newest", type: "text", sort: false, value: newest, cell: (d) => <>{newest(d)}</> },
  ];
  const line = shown.textContent!, at = new Map(all.map((d, i) => [d, i]));
  dataTable<Dev>(table, {
    cols, order: "recent", dir: "desc", empty: "No publisher passes these filters.",
    // the order the build wrote: most launches in 30 days, then most in the store
    load: localRows(all, cols, (a, b) => at.get(a)! - at.get(b)!),
    loaded: (p, filtered) => (shown.textContent = filtered ? `${fmt(p.matched)} of ${fmt(all.length)} match` : line),
  });
}
