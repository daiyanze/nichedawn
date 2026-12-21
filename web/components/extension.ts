/** What the extension pages (/items, /item) share: asking the Worker and the rows of a name search. */
import type { ItemHit } from "../../src/items";
import { icon } from "./ui";
import { esc, fmt, request } from "../lib/site";

export const t = (day: string) => Date.parse(day + "T00:00:00Z");

export async function ask<T>(url: string): Promise<T> {
  const r = await request(url);
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

export const hitRows = (hits: ItemHit[]) => hits.map((x) => `<tr><td>${icon(x.id)}<a class="t" href="/item?id=${x.id}" translate="no">${esc(x.name)}</a></td>
<td class="n">${x.users === null ? "" : fmt(x.users)}</td><td class="n">${x.rating && x.ratings ? `${x.rating.toFixed(1)} (${fmt(x.ratings)})` : ""}</td>
<td translate="no">${esc(x.category ?? "")}</td><td class="mono nw">${x.created ?? ""}</td><td class="mono nw">${x.updated ?? ""}</td><td class="mono nw">${x.read ?? ""}</td></tr>`).join("");

export const HIT_HEAD = `<thead><tr><th>extension</th><th class="n">users</th><th class="n">rating (count)</th><th>category</th><th>launched</th><th>updated</th><th>read on</th></tr></thead>`;

export const mono = (v: string | null) => `<span class="mono nw">${v ?? ""}</span>`;
