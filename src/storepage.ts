/** Reading one extension's store page from the Worker: for the instant check (live.ts) and when an entry is corrected (requests.ts). */
import { CHECK, SCAN, USER_AGENT } from "./config";
import { blobs, parseItems } from "./cws";
import { StoreBusy } from "./live";
import { liveSpent } from "./rules";
import { tally } from "./traffic";
import type { Item } from "./types";

/** One store page. 429, 503 or a page with no data (a block or captcha page) means the store is throttling us: StoreBusy. */
export async function storePage(id: string): Promise<Item | null> {
  const r = await fetch(`${SCAN.storeBase}/detail/x/${id}?hl=en`, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en-US" }, signal: AbortSignal.timeout(10_000) });
  if (r.status === 429 || r.status === 503) throw new StoreBusy(`HTTP ${r.status}`);
  if (!r.ok) return null;
  const html = await r.text();
  if (!blobs(html).length) throw new StoreBusy("no store data");
  return parseItems(html).get(id) ?? null;
}

/** One extension from the store: null when it has no such page, "busy" when the store is not asked or does not answer now. */
export type StorePage = (id: string) => Promise<Item | null | "busy">;

/** Set for CHECK.busyMinutes after the store throttled us; per Cloudflare location, like the cache. */
export const busyKey = (origin: string) => new Request(`${origin}/_internal/store-busy`);
export const setBusy = (origin: string) => caches.default.put(busyKey(origin), new Response("1", { headers: { "Cache-Control": `max-age=${CHECK.busyMinutes * 60}` } }));

/** Reading single pages for a person: not while the store is throttling us or once the day's pages are read (rules.ts), nor on a site that reads none (LIVE_CHECK "off"). */
export const storeReader = (env: Parameters<typeof tally>[0] & { LIVE_CHECK?: string }, origin: string): StorePage => async (id) => {
  if (env.LIVE_CHECK === "off" || (await caches.default.match(busyKey(origin))) || (await liveSpent(env))) return "busy";
  tally(env)?.add("live");
  try {
    return await storePage(id);
  } catch (e) {
    if (e instanceof StoreBusy) {
      tally(env)?.add("store");
      await setBusy(origin);
    } else console.error("store page:", e);
    return "busy";
  }
};
