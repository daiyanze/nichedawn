/** /dev?id=: the extensions of one publisher, a page at a time (src/lists.ts). */
import { publisherName } from "../lib/names";
import type { DevAnswer } from "../../src/lists";
import type { ItemHit } from "../../src/items";
import { askRows, dataTable, type Col } from "../components/datatable";
import { Chip, Icon, plural } from "../components/ui";
import { fmt, q, show, title } from "../lib/site";

const cols: Col<ItemHit>[] = [
  { key: "name", label: "extension", type: "text", cell: (i) => <><Icon id={i.id} /><a class="t" href={`/item?id=${i.id}`} translate="no">{i.name}</a></> },
  { key: "users", label: "users", type: "num", num: true, cell: (i) => fmt(i.users) },
  { key: "created", label: "launched", type: "date", cell: (i) => <span class="mono nw">{i.created ?? ""}</span> },
];

export default async function devPage() {
  const id = new URLSearchParams(location.search).get("id") ?? "", table = <div></div> as HTMLElement;
  let d!: DevAnswer;
  title("Publisher");
  try {
    await dataTable<ItemHit>(table, { cols, order: "created", dir: "desc", empty: "No extension passes these filters.", load: askRows<ItemHit, DevAnswer>(`/api/dev?id=${q(id)}`, (a) => { d = a; }) }).ready;
  } catch (e) {
    return show(<h1>Publisher</h1>, <p class="err">{(e as Error).message}</p>);
  }
  if (!d.total) return show(<h1>Publisher</h1>, <p class="meta">No extension of this publisher is known. <a href="/devs">All publishers</a></p>);
  title(publisherName(d.name, id));
  show(
    <h1 title={id}>{publisherName(d.name, id)} {d.bulk ? <Chip cls="s-suspected-spam" label="Bulk launches" /> : ""}</h1>,
    <p class="sub">
      {fmt(d.n)} {plural(d.n, "extension")} in the store, {d.recent} launched in the last 30 days.
      {d.total < d.n ? ` The newest ${fmt(d.total)} are listed.` : ""} <a href="/devs">All publishers</a>
    </p>,
    table,
  );
}
