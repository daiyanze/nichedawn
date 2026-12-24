/** /ports: terms with users on Chrome and next to nothing in another browser's store. The Worker gives a page of them (src/lists.ts). */
import type { PortsAnswer } from "../../src/lists";
import { storeUrl, STORE_LABEL, type TermStore } from "../../src/stores";
import { askRows, dataTable, type Col } from "../components/datatable";
import { Help, VerdictChip } from "../components/ui";
import { fmt, q, show, title } from "../lib/site";

const NOTE = "Terms of the latest Chrome scan whose biggest Chrome extension has 1,000 users or more, while another browser's store has no extension with the term, or none with 100 users.";

export default async function portsPage() {
  title("Port gaps");
  const head = <h1>Port gaps<Help>{NOTE} The other store's extensions are matched on the words of the term in a row, in the name or the summary. Firefox is read whole once a day from Mozilla's add-ons API. Click a column to sort by it; the boxes under the heads filter the rows.</Help></h1>;
  show(head, <p class="loading">Loading…</p>);
  const shown = <span class="meta"></span> as HTMLElement;
  const table = <div></div> as HTMLElement;
  const cols: Col<TermStore>[] = [
    { key: "term", label: "term", type: "text", cell: (r) => <a class="t" href={`/term?t=${q(r.term)}`}>{r.term}</a> },
    { key: "verdict", label: "on Chrome", type: "cat", cell: (r) => (r.verdict ? <VerdictChip v={r.verdict} /> : "") },
    { key: "chrome", label: "Chrome leader's users", type: "num", num: true, cell: (r) => fmt(r.chrome_users ?? 0) },
    { key: "store", label: "open in", type: "cat", cell: (r) => <span translate="no">{STORE_LABEL[r.store] ?? r.store}</span> },
    { key: "n", label: "extensions there", type: "num", num: true, cell: (r) => fmt(r.n) },
    { key: "leader", label: "biggest there", type: "text", cell: (r) => (r.leader && r.leader_slug ? <a href={storeUrl(r.store, r.leader_slug)} translate="no">{r.leader.slice(0, 50)}</a> : "") },
    { key: "users", label: "its users", type: "num", num: true, cell: (r) => (r.n ? fmt(r.leader_users ?? 0) : "") },
  ];
  let got!: PortsAnswer;
  try {
    await dataTable<TermStore>(table, {
      cols, order: "chrome", dir: "desc", empty: "No term passes these filters.",
      load: askRows<TermStore, PortsAnswer>("/api/ports", (a) => { got = a; }),
      loaded: (p, filtered) => (shown.textContent = filtered ? `${fmt(p.matched)} of ${fmt(got.total)} match` : got.day ? `${fmt(got.total)} open, other stores read ${got.day}` : ""),
    }).ready;
  } catch (e) {
    return show(head, <p class="err">{(e as Error).message}</p>);
  }
  if (!got.total) return show(head, <p class="meta">None yet: the other stores are compared after the next daily read.</p>);
  show(head, <div class="fbar">{shown}</div>, table);
}
