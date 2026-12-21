/** /ports: terms with users on Chrome and next to nothing in another browser's store. */
import { storeUrl, STORE_LABEL, type Ports, type TermStore } from "../../src/stores";
import { dataTable, localRows, type Col } from "../components/datatable";
import { Help, VerdictChip } from "../components/ui";
import { fmt, q, request, show, title } from "../lib/site";

const NOTE = "Terms of the latest Chrome scan whose biggest Chrome extension has 1,000 users or more, while another browser's store has no extension with the term, or none with 100 users.";

export default async function portsPage() {
  title("Port gaps");
  const head = <h1>Port gaps<Help>{NOTE} The other store's extensions are matched on the words of the term in a row, in the name or the summary. Firefox is read whole once a day from Mozilla's add-ons API. Click a column to sort by it; the boxes under the heads filter the rows.</Help></h1>;
  show(head, <p class="loading">Loading…</p>);
  let got: Ports & { error?: string };
  try {
    got = (await (await request("/api/ports")).json()) as Ports & { error?: string };
  } catch (e) {
    got = { day: null, rows: [], error: String(e) };
  }
  if (got.error) return show(head, <p class="err">{got.error}</p>);
  const all = got.rows ?? [];
  const shown = <span class="meta">{got.day ? `${fmt(all.length)} open, other stores read ${got.day}` : ""}</span> as HTMLElement;
  const table = <div></div> as HTMLElement;
  show(head, <div class="fbar">{shown}</div>, table);
  if (!all.length) return void table.append(<p class="meta">None yet: the other stores are compared after the next daily read.</p>);
  const cols: Col<TermStore>[] = [
    { key: "term", label: "term", type: "text", value: (r) => r.term, cell: (r) => <a class="t" href={`/term?t=${q(r.term)}`}>{r.term}</a> },
    { key: "verdict", label: "on Chrome", type: "cat", value: (r) => r.verdict ?? "", cell: (r) => (r.verdict ? <VerdictChip v={r.verdict} /> : "") },
    { key: "chrome", label: "Chrome leader's users", type: "num", num: true, value: (r) => r.chrome_users ?? 0, cell: (r) => fmt(r.chrome_users ?? 0) },
    { key: "store", label: "open in", type: "cat", value: (r) => STORE_LABEL[r.store] ?? r.store, cell: (r) => <span translate="no">{STORE_LABEL[r.store] ?? r.store}</span> },
    { key: "n", label: "extensions there", type: "num", num: true, value: (r) => r.n, cell: (r) => fmt(r.n) },
    { key: "leader", label: "biggest there", type: "text", value: (r) => r.leader ?? "", cell: (r) => (r.leader && r.leader_slug ? <a href={storeUrl(r.store, r.leader_slug)} translate="no">{r.leader.slice(0, 50)}</a> : "") },
    { key: "users", label: "its users", type: "num", num: true, value: (r) => r.leader_users ?? 0, cell: (r) => (r.n ? fmt(r.leader_users ?? 0) : "") },
  ];
  const line = shown.textContent!, at = new Map(all.map((r, i) => [r, i]));
  dataTable<TermStore>(table, {
    cols, order: "chrome", dir: "desc", empty: "No term passes these filters.",
    load: localRows(all, cols, (a, b) => at.get(a)! - at.get(b)!),
    loaded: (p, filtered) => (shown.textContent = filtered ? `${fmt(p.matched)} of ${fmt(all.length)} match` : line),
  });
}
