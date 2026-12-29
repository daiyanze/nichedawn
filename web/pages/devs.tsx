/** /devs: publishers that launched something in the last 30 days, counted over the whole store. The Worker gives a page of them (src/lists.ts). */
import type { DevRow, DevsAnswer } from "../../src/lists";
import { setQuery } from "../../lean";
import { askRows, dataTable, type Col } from "../components/datatable";
import { Chip, Help } from "../components/ui";
import { publisherName } from "../lib/names";
import { fmt, q, show, title } from "../lib/site";

const NOTE = "Publishers that launched something in the last 30 days, counted over the whole store.";

export default async function devsPage() {
  title("Publishers");
  // the old address for bulk launchers only
  if (new URLSearchParams(location.search).get("bulk") === "1") setQuery({ "f.bulk": "yes" });
  const shown = <span class="meta" id="dn"></span> as HTMLElement;
  const table = <div id="dt"></div> as HTMLElement;
  const cols: Col<DevRow>[] = [
    { key: "name", label: "publisher", type: "text", cell: (d) => <a class="t" href={`/dev?id=${q(d.id)}`} title={d.id}>{publisherName(d.name, d.id)}</a> },
    { key: "bulk", label: "", type: "cat", choice: (v) => (v === "yes" ? "Bulk launches" : "Not in bulk"), cell: (d) => (d.bulk ? <Chip cls="s-suspected-spam" label="Bulk launches" /> : "") },
    { key: "recent", label: "launched in 30 days", type: "num", num: true, cell: (d) => String(d.recent) },
    { key: "items", label: "in the store", type: "num", num: true, cell: (d) => fmt(d.n) },
    { key: "users", label: "most users", type: "num", num: true, cell: (d) => fmt(d.most) },
    { key: "newest", label: "newest", type: "text", sort: false, cell: (d) => <>{d.newest}</> },
  ];
  let got!: DevsAnswer;
  const drawn = dataTable<DevRow>(table, {
    cols, order: "recent", dir: "desc", empty: "No publisher passes these filters.",
    load: askRows<DevRow, DevsAnswer>("/api/devs", (a) => { got = a; }),
    loaded: (p, filtered) => (shown.textContent = filtered ? `${fmt(p.matched)} of ${fmt(got.total)} match` : `${fmt(got.total)} publishers, ${fmt(got.bulk)} launching in bulk`),
  });
  const head = <h1>Publishers<Help>{NOTE} Only publishers with two or more extensions are listed. Bulk launches: five or more launches in 30 days with almost no users, usually generated listings. Click a column to sort by it; the boxes under the heads filter the rows.</Help></h1>;
  try {
    await drawn.ready;
  } catch (e) {
    return show(head, <p class="err">{(e as Error).message}</p>);
  }
  if (!got.total) return show(head, <p class="meta">None yet: publishers are recorded from the first scan after this page was added.</p>);
  show(head, <div class="fbar">{shown}</div>, table);
}
