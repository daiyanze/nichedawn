/**
 * Firefox add-ons, read from Mozilla's public add-ons API (addons.mozilla.org/api/v5, no sign-in): every
 * extension with its name, summary, daily users, dates and home page. The API pages through 30,000 results
 * of one search at most, so the whole list is read by ranges of creation dates, a range split in two until it fits.
 */
import { AMO, USER_AGENT } from "./config";
import { toks } from "./check";

/** One extension of another store, as kept in D1's store_items. */
export interface StoreItem {
  id: string;
  /** the part of its address in the store */
  slug: string;
  name: string;
  summary: string;
  users: number | null;
  weekly: number | null;
  rating: number | null;
  ratings: number | null;
  /** YYYY-MM-DD */
  created: string | null;
  updated: string | null;
  site: string | null;
  publisher: string | null;
}

type Text = Record<string, string | null> | string | null | undefined;

/** A translated field in the listing's own language, then English, then whatever there is. */
export function text(v: Text, locale?: string | null): string {
  if (!v) return "";
  if (typeof v === "string") return v;
  return (locale && v[locale]) || v["en-US"] || Object.values(v).find((x) => x) || "";
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const dayOf = (v: unknown) => (typeof v === "string" && /^\d{4}-\d\d-\d\d/.test(v) ? v.slice(0, 10) : null);

/** One result of the API as a StoreItem; null when it has no id or name. */
export function amoItem(x: Record<string, any>): StoreItem | null {
  const name = text(x?.name, x?.default_locale).trim();
  if (!x || (typeof x.id !== "number" && typeof x.id !== "string") || !name) return null;
  const site = text(x.homepage?.url ?? x.homepage, x.default_locale);
  return {
    id: String(x.id), slug: typeof x.slug === "string" ? x.slug : String(x.id), name, summary: text(x.summary, x.default_locale).trim(),
    users: num(x.average_daily_users), weekly: num(x.weekly_downloads), rating: num(x.ratings?.average), ratings: num(x.ratings?.count),
    created: dayOf(x.created), updated: dayOf(x.last_updated), site: /^https?:\/\//.test(site) ? site.slice(0, 300) : null,
    publisher: typeof x.authors?.[0]?.name === "string" ? x.authors[0].name : null,
  };
}

/** The words of a text between two spaces, so `LIKE '% a b %'` finds the words a b in a row. */
export const words = (s: string | null | undefined) => ` ${toks(s).join(" ")} `;

export interface Page { count: number; page_count: number; results: Record<string, any>[] }

/** The day halfway between two days. */
export function midDay(from: string, to: string): string {
  const a = Date.parse(from + "T00:00:00Z"), b = Date.parse(to + "T00:00:00Z");
  return new Date(a + Math.floor((b - a) / 2 / 86400000) * 86400000).toISOString().slice(0, 10);
}

export interface ReadAll { items: Map<string, StoreItem>; counted: number; requests: number; errors: number }

/**
 * Every extension created from `from` up to (not including) `to`. `page` answers one page of the range, 1-based.
 * A range the API counts above `window` is split in two; a one-day range that still does not fit is read as far as it goes.
 */
export async function readAll(page: (from: string, to: string, n: number) => Promise<Page | null>, from: string, to: string,
  opt: { window?: number; pageSize?: number; log?: (s: string) => void } = {}): Promise<ReadAll> {
  const window = opt.window ?? AMO.window, size = opt.pageSize ?? AMO.pageSize;
  const out: ReadAll = { items: new Map(), counted: 0, requests: 0, errors: 0 };
  const take = (p: Page) => { for (const r of p.results) { const x = amoItem(r); if (x) out.items.set(x.id, x); } };
  const range = async (a: string, b: string) => {
    out.requests++;
    const first = await page(a, b, 1);
    if (!first) return void out.errors++;
    const mid = midDay(a, b);
    if (first.count > window && mid > a && mid < b) {
      await range(a, mid);
      await range(mid, b);
      return;
    }
    out.counted += first.count;
    take(first);
    const pages = Math.min(Math.ceil(first.count / size), Math.floor(window / size));
    opt.log?.(`${a} to ${b}: ${first.count} extensions, ${pages} pages`);
    for (let n = 2; n <= pages; n++) {
      out.requests++;
      const p = await page(a, b, n);
      if (p) take(p); else out.errors++;
    }
  };
  await range(from, to);
  return out;
}

export class Throttled extends Error {}

/** The API's page fetcher: one request at a time, AMO.delayMs apart, waiting out a short "throttled" answer. With a `query` it reads that search and no range of days. */
export function amoPages(fetcher: typeof fetch = fetch, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), query?: string) {
  let last = 0;
  return async (from: string, to: string, n: number): Promise<Page | null> => {
    const url = `${AMO.base}?type=extension&${query ?? `sort=created&created__gte=${from}&created__lt=${to}`}&page_size=${AMO.pageSize}&page=${n}`;
    for (let t = 1; t <= AMO.tries; t++) {
      const wait = last + AMO.delayMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      try {
        const r = await fetcher(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(60_000) });
        if (r.status === 429) {
          const s = Number(/in (\d+) seconds/.exec(await r.text())?.[1] ?? r.headers.get("Retry-After") ?? 60);
          if (s > AMO.maxThrottleSeconds) throw new Throttled(`the add-ons API asked for ${s} seconds of quiet`);
          await sleep((s + 1) * 1000);
          continue;
        }
        if (r.status === 404) return { count: 0, page_count: 0, results: [] }; // past the last page: the list shrank while it was read
        if (r.ok) return (await r.json()) as Page;
      } catch (e) {
        if (e instanceof Throttled) throw e;
      }
      await sleep(5000 * t);
    }
    return null;
  };
}
