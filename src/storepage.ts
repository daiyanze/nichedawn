/** Reading one extension's store page from the Worker: for the instant check (live.ts) and when an entry is corrected (requests.ts). */
import { SCAN, USER_AGENT } from "./config";
import { blobs, parseItems } from "./cws";
import { StoreBusy } from "./live";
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
