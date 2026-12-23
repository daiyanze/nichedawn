/**
 * An extension's Firefox version and how it is rated there: /api/firefox?id=, for the extension page.
 *
 * Only the number of ratings by stars is shown, with links to Mozilla's own reviews pages. The words of a review are
 * their writer's: Mozilla's terms give Mozilla a licence to them and nobody else, so none is read, kept or shown here.
 * The counts come from the add-on's own record (public API, no sign-in), which carries no review.
 *
 * Which Firefox add-on is the same extension is not written anywhere. It is taken as the same one only when the
 * product name is the same and so is the website or the publisher; with any doubt there is no answer.
 */
import { AMO, USER_AGENT } from "./config";
import { toks } from "./check";
import { ItemError, type Db } from "./items";

/** What is compared of the two. `site` is an address or just its host. */
export interface Side { name: string; site: string | null; publisher: string | null }
export interface Candidate extends Side { id: string; slug: string; users: number | null; rating: number | null; ratings: number | null; read: string }

export interface Twin {
  name: string;
  slug: string;
  users: number | null;
  rating: number | null;
  ratings: number | null;
  /** how many ratings of one star and of two; null when Mozilla did not answer */
  low: { one: number; two: number } | null;
}

/** Sites many publishers share: the same one says nothing about who made the extension. */
const SHARED = ["github.com", "github.io", "gitlab.com", "google.com", "chrome.com", "mozilla.org", "notion.site", "notion.so", "vercel.app", "netlify.app", "pages.dev", "workers.dev", "web.app",
  "wordpress.com", "blogspot.com", "medium.com", "twitter.com", "x.com", "facebook.com", "youtube.com", "t.me", "ko-fi.com", "patreon.com", "buymeacoffee.com", "wixsite.com", "carrd.co"];

const under = (host: string, of: string) => host === of || host.endsWith(`.${of}`);

/** The host of a site, without www; null for a shared one. */
export function ownHost(site: string | null): string | null {
  if (!site) return null;
  try {
    const h = new URL(/^https?:\/\//.test(site) ? site : `https://${site}`).hostname.replace(/^www\./, "");
    return h.includes(".") && !SHARED.some((s) => under(h, s)) ? h : null;
  } catch {
    return null;
  }
}

/** The product's name: what comes before the first colon, dash, bar, comma or bracket, as words. */
export const product = (name: string) => toks(name.split(/\s[-–—]\s|[:|(,–—]/)[0]).join(" ");

/** A publisher's name without its case, signs and company form. */
export const maker = (p: string | null) => (p ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\b(inc|llc|ltd|limited|gmbh|corp|corporation|co)\b/g, "").replace(/\s+/g, " ").trim();

/** True when both are the same extension as far as can be told: the same product name, and the same website or publisher. */
export function same(a: Side, b: Side): boolean {
  const p = product(a.name);
  if (!p || p !== product(b.name)) return false;
  const x = ownHost(a.site), y = ownHost(b.site);
  return (!!x && !!y && (under(x, y) || under(y, x))) || (!!maker(a.publisher) && maker(a.publisher) === maker(b.publisher));
}

/** The one candidate that is the same extension; null for none, and for several that cannot be told apart. */
export function pick<T extends Side>(x: Side, from: T[]): T | null {
  const hits = from.filter((c) => same(x, c));
  if (hits.length < 2) return hits[0] ?? null;
  const exact = hits.filter((c) => toks(c.name).join(" ") === toks(x.name).join(" "));
  return exact.length === 1 ? exact[0] : null;
}

const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

/** The Firefox add-on that is this extension, from the daily read of Mozilla's list. */
export async function firefoxTwin(db: Db, id: string): Promise<Candidate | null> {
  if (!/^[a-p]{32}$/.test(id)) throw new ItemError("Not an extension id.");
  const [x] = await all<Side>(db, "SELECT i.name, i.site, d.pub_name AS publisher FROM items i LEFT JOIN details d ON d.id = i.id WHERE i.id = ?1", id);
  const p = x && product(x.name);
  if (!p) return null;
  // nt is the name's words between spaces (stores.ts), so names that start with the product are one range of it
  const start = ` ${p} `;
  return pick(x, await all<Candidate>(db, `SELECT id, slug, name, site, publisher, users, rating, ratings, read FROM store_items
    WHERE store = 'firefox' AND nt >= ?1 AND nt < ?2 LIMIT 500`, start, `${start}\u{10ffff}`));
}

/** When Mozilla asks for quiet, this isolate asks nothing until then. */
let quietUntil = 0;

/** The ratings of one star and of two, from the add-on's record; null when there is no good answer in time. */
export async function lowRatings(id: string, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Twin["low"]> {
  if (now < quietUntil) return null;
  try {
    const r = await fetcher(`${AMO.addon}${encodeURIComponent(id)}/?show_grouped_ratings=true`, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
    if (r.status === 429 || r.status === 503) quietUntil = now + 30 * 60_000;
    if (!r.ok) return null;
    const g = ((await r.json()) as { ratings?: { grouped_counts?: Record<string, unknown> } }).ratings?.grouped_counts;
    const one = g?.["1"], two = g?.["2"];
    return typeof one === "number" && typeof two === "number" ? { one, two } : null;
  } catch {
    return null;
  }
}

/** What /api/firefox answers: the add-on with its low ratings, or null in `firefox` when there is none to be sure of. */
export async function firefoxOf(db: Db, id: string, low = lowRatings): Promise<{ firefox: Twin | null }> {
  const t = await firefoxTwin(db, id);
  return { firefox: t && { name: t.name, slug: t.slug, users: t.users, rating: t.rating, ratings: t.ratings, low: t.ratings ? await low(t.id) : null } };
}
