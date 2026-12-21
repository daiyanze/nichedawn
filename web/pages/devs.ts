/** /devs: publishers that launched something in the last 30 days, counted over the whole store. */
import type { Dev } from "../../src/devs";
import { dataTable, localRows, type Col } from "../components/datatable";
import { chip, help } from "../components/ui";
import { app, esc, fmt, q, title } from "../lib/site";
import { devs } from "../lib/devs";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/data/devs.json"];

const NOTE = "Publishers that launched something in the last 30 days, counted over the whole store.";

export default async function devsPage() {
  const all = await devs();
  title("Publishers");
  // the old address for bulk launchers only
  if (new URLSearchParams(location.search).get("bulk") === "1") history.replaceState(history.state, "", "/devs?f.bulk=yes");
  app.innerHTML = `<h1>Publishers${help(`${NOTE} Only publishers with two or more extensions are listed. Bulk launches: five or more launches in 30 days with almost no users, usually generated listings. Click a column to sort by it; the boxes under the heads filter the rows.`)}</h1>
<div class="fbar"><span class="meta" id="dn">${fmt(all.length)} publishers, ${fmt(all.filter((d) => d.bulk).length)} launching in bulk</span></div><div id="dt"></div>`;
  if (!all.length) return void (document.getElementById("dt")!.innerHTML = "<p class='meta'>None yet: publishers are recorded from the first scan after this page was added.</p>");
  // lists built before the whole store was counted carry no n or most
  const most = (d: Dev) => d.most ?? Math.max(...d.items.map((i) => i.users));
  const count = (d: Dev) => d.n ?? d.items.length;
  const newest = (d: Dev) => d.items.slice(0, 3).map((i) => i.name.slice(0, 40)).join(", ");
  const cols: Col<Dev>[] = [
    { key: "name", label: "publisher", type: "text", value: (d) => d.name || d.id, cell: (d) => `<a class="t" href="/dev?id=${q(d.id)}">${esc(d.name || d.id)}</a>` },
    { key: "bulk", label: "", type: "cat", value: (d) => (d.bulk ? "yes" : null), choice: () => "Bulk launches", cell: (d) => (d.bulk ? chip("s-suspected-spam", "Bulk launches") : "") },
    { key: "recent", label: "launched in 30 days", type: "num", num: true, value: (d) => d.recent, cell: (d) => String(d.recent) },
    { key: "items", label: "in the store", type: "num", num: true, value: count, cell: (d) => fmt(count(d)) },
    { key: "users", label: "most users", type: "num", num: true, value: most, cell: (d) => fmt(most(d)) },
    { key: "newest", label: "newest", type: "text", sort: false, value: newest, cell: (d) => esc(newest(d)) },
  ];
  const shown = document.getElementById("dn")!, line = shown.textContent!, at = new Map(all.map((d, i) => [d, i]));
  dataTable<Dev>(document.getElementById("dt")!, {
    cols, order: "recent", dir: "desc", empty: "No publisher passes these filters.",
    // the order the build wrote: most launches in 30 days, then most in the store
    load: localRows(all, cols, (a, b) => at.get(a)! - at.get(b)!),
    loaded: (p, filtered) => (shown.textContent = filtered ? `${fmt(p.matched)} of ${fmt(all.length)} match` : line),
  });
}
