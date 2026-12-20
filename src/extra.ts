/**
 * The optional extra data source.
 *
 * The scan finds the extensions for a term by name, from the sitemap and the detail pages. Anything
 * else that knows which extensions belong to a term can add them: put a file extra/<day>.json in
 * DATA_DIR, shaped { "<term>": [Item, ...] }, and `bun run judge` counts those extensions for the
 * term too (an id listed both ways counts once). `bun run extra` fills that file from the D1 table
 * `extra_items`, which any other job may write. With no file, nothing changes.
 */
import { REMOVED } from "./config";
import { getJson, type Store } from "./store";
import type { Extra, Item } from "./types";

export const extraKey = (day: string) => `extra/${day}.json`;

const isItem = (x: unknown): x is Item =>
  !!x && typeof x === "object" && /^[a-p]{32}$/.test(String((x as Item).id)) && typeof (x as Item).name === "string";

/** The day's extra evidence; malformed entries and extensions taken out on request (config.REMOVED) are dropped. */
export async function loadExtra(store: Store, day: string): Promise<Extra> {
  const raw = await getJson<Record<string, unknown>>(store, extraKey(day), {});
  const out: Extra = {};
  for (const [term, items] of Object.entries(raw)) {
    if (!Array.isArray(items)) continue;
    const good = items.filter(isItem).filter((x) => !REMOVED.includes(x.id)).map((x) => ({
      id: x.id, name: x.name, desc: typeof x.desc === "string" ? x.desc.slice(0, 400) : null, site: x.site ?? null, cat: x.cat ?? null,
      users: typeof x.users === "number" ? x.users : null, created: typeof x.created === "number" ? x.created : null,
      rating: typeof x.rating === "number" ? x.rating : null, nr: typeof x.nr === "number" ? x.nr : null,
    }));
    if (good.length) out[term.toLowerCase()] = good;
  }
  return out;
}
