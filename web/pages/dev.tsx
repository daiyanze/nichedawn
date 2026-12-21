/** /dev?id=: every extension of one publisher. */
import type { Dev } from "../../src/devs";
import type { ItemHit } from "../../src/items";
import { Chip, Icon, plural } from "../components/ui";
import { fmt, q, request, show, title } from "../lib/site";
import { devs } from "../lib/devs";

/** Read with the page's code when a link to it is pointed at. */
export const reads = () => ["/data/devs.json"];

const iso = (t: number | null) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : "");

/** Every extension of one publisher, from the database; the list's newest ten when the database cannot answer. */
async function devItems(id: string, d: Dev | undefined): Promise<{ items: Dev["items"]; all: boolean }> {
  try {
    const r = await request(`/api/dev?id=${q(id)}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { items } = (await r.json()) as { items: ItemHit[] };
    return { items: items.map((x) => ({ id: x.id, name: x.name, users: x.users ?? 0, created: x.created ? Date.parse(x.created + "T00:00:00Z") / 1000 : null })), all: true };
  } catch {
    return { items: d?.items ?? [], all: false };
  }
}

export default async function devPage() {
  const id = new URLSearchParams(location.search).get("id") ?? "";
  const d = (await devs()).find((x) => x.id === id);
  const { items, all } = await devItems(id, d);
  title(d?.name || "Publisher");
  if (!items.length) return show(<h1>Publisher</h1>, <p class="meta">No extension of this publisher is known. <a href="/devs">All publishers</a></p>);
  const n = all ? items.length : d?.n ?? items.length;
  const recent = d?.recent ?? items.filter((i) => i.created && Date.now() / 1000 - i.created <= 30 * 86400).length;
  show(
    <h1>{d?.name || id} {d?.bulk ? <Chip cls="s-suspected-spam" label="Bulk launches" /> : ""}</h1>,
    <p class="sub">
      {fmt(n)} {plural(n, "extension")} in the store, {recent} launched in the last 30 days.
      {all ? "" : ` The newest ${fmt(items.length)} are shown: the database did not answer.`} <a href="/devs">All publishers</a>
    </p>,
    <div class="card scroll">
      <table>
        <thead><tr><th>extension</th><th class="n">users</th><th>launched</th></tr></thead>
        <tbody>
          {items.map((i) => (
            <tr><td><Icon id={i.id} /><a href={`/item?id=${i.id}`}>{i.name}</a></td><td class="n">{fmt(i.users)}</td><td class="mono">{iso(i.created)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>,
  );
}
