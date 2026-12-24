/** What the extension pages (/items, /item) share: asking the Worker and the table of a name search. */
import type { ItemHit } from "../../src/items";
import { Tick } from "./tick";
import { Icon, Stars } from "./ui";
import { fmt, request } from "../lib/site";

export const t = (day: string) => Date.parse(day + "T00:00:00Z");

export async function ask<T>(url: string): Promise<T> {
  const r = await request(url);
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

/** A day, or nothing, in the narrow figures the tables use for dates. */
export const Mono = ({ v }: { v: string | null }) => <span class="mono nw">{v ?? ""}</span>;

/** The box to tick it for a comparison, and the extension's icon and name, linking to its page. Names are the store's words: never translated. */
export const ItemName = ({ x }: { x: { id: string; name: string } }) => <><Tick x={x} /><Icon id={x.id} /><a class="t" href={`/item?id=${x.id}`} translate="no">{x.name}</a></>;

/** Extensions found by a name search (or of one publisher), the biggest first. */
export const HitTable = ({ hits }: { hits: ItemHit[] }) => (
  <div class="card scroll">
    <table>
      <thead><tr><th>extension</th><th class="n">users</th><th class="n">rating (count)</th><th>category</th><th>launched</th><th>updated</th><th>read on</th></tr></thead>
      <tbody>
        {hits.map((x) => (
          <tr>
            <td><ItemName x={x} /></td>
            <td class="n">{x.users === null ? "" : fmt(x.users)}</td><td class="n">{x.rating && x.ratings ? <><Stars v={x.rating} /> <span class="meta">({fmt(x.ratings)})</span></> : ""}</td>
            <td translate="no">{x.category ?? ""}</td><td class="mono nw">{x.created ?? ""}</td><td class="mono nw">{x.updated ?? ""}</td><td class="mono nw">{x.read ?? ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
