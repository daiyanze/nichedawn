/**
 * What the browser extension says about the website a person is on (/api/sites/here): how many extensions are made for it and by whom they are
 * used, what could be done better there (Chance), and what is new. Made from the site's own list (sites.ts), its extensions' ratings, and the
 * ones that left the store, which the daily job keeps in `site_gone` (sitesmake.ts).
 */
import { GAP, SITES } from "./config";
import { missingTable, type Db } from "./items";
import type { SiteSet } from "./me";
import { recentSince } from "./namecounts";
import { hostIn } from "./sitehost";
import { daysTo, removedIds, siteFacts, type Coverage, type SiteFacts, type SiteItem, type SiteWhole } from "./sites";

/** An extension many people use that can be replaced, and why: gone since a day, days without an update, or a low rating. At least one is there. */
export interface Chance { id: string; name: string; users: number; gone: string | null; stale: number | null; rating: number | null; ratings: number | null }
export interface SiteNews { fresh: SiteItem[]; rising: SiteItem[] }
export interface SitePanel { asked: string; facts: SiteFacts | null; top: SiteItem[]; chances: Chance[]; more: number; news: SiteNews; coverage: Coverage;
  /** Where the icons of all of them are, by id: the panel takes them from Google itself, not one by one through /icon/. */
  icons?: Record<string, string> }
export interface Rated { id: string; rating: number | null; ratings: number | null }
export interface GoneItem { id: string; name: string; users: number; day: string }

const rows = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

export interface SiteExtra { rated: Rated[]; gone: GoneItem[] }
/** The ratings of a site's bigger extensions, and which ones left. Asked beside readSite, whose lists have neither. */
export async function readExtra(db: Db, { row, items }: SiteWhole): Promise<SiteExtra> {
  if (!row) return { rated: [], gone: [] };
  const ids = items.filter((x) => x.users >= GAP.minUsers).slice(0, SITES.panel.rated).map((x) => x.id);
  const [rated, gone, off] = await Promise.all([
    ids.length ? rows<Rated>(db, `SELECT id, rating, ratings FROM items WHERE id IN (${ids.map(() => "?").join(",")})`, ...ids) : [],
    rows<GoneItem>(db, "SELECT id, name, users, day FROM site_gone WHERE site = ? ORDER BY users DESC", row.site), removedIds(db),
  ]);
  return { rated, gone: gone.filter((x) => !off.has(x.id)) };
}

/** The extensions a panel shows, in all its lists. */
export const shownIn = (p: SitePanel) => [...new Set([...p.top, ...p.chances, ...p.news.fresh, ...p.news.rising].map((x) => x.id))];
/** The addresses of the icons of these extensions, where they are known. */
export async function readIcons(db: Db, ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  try {
    return Object.fromEntries((await rows<{ id: string; url: string }>(db, `SELECT id, url FROM icons WHERE id IN (${ids.map(() => "?").join(",")}) AND url IS NOT NULL`, ...ids)).map((r) => [r.id, r.url]));
  } catch (e) {
    if (missingTable(e)) return {};
    throw e;
  }
}

export function chancesOf(items: SiteItem[], { rated, gone }: SiteExtra, set: Pick<SiteSet, "stale">, now = Date.now()): Chance[] {
  const by = new Map(rated.map((r) => [r.id, r]));
  const here = items.filter((x) => x.users >= GAP.minUsers).map((x): Chance => {
    const r = by.get(x.id), old = x.updated ? daysTo(x.updated, now) : 0;
    // rounded first: 3.46 is shown as 3.5, which would not look low
    const rating = Math.round((r?.rating ?? 5) * 10) / 10, low = rating < GAP.lowRating && (r?.ratings ?? 0) >= GAP.minRatings;
    return { id: x.id, name: x.name, users: x.users, gone: null, stale: old >= set.stale ? old : null, rating: low ? rating : null, ratings: low ? r!.ratings : null };
  }).filter((c) => c.stale !== null || c.rating !== null);
  return [...gone.map((g): Chance => ({ id: g.id, name: g.name, users: g.users, gone: g.day, stale: null, rating: null, ratings: null })), ...here].sort((a, b) => b.users - a.users);
}

export function newsOf(items: SiteItem[], set: Pick<SiteSet, "grow">, now = Date.now()): SiteNews {
  const since = recentSince(now), n = SITES.panel.news;
  return {
    fresh: items.filter((x) => x.created >= since).slice(0, n),
    rising: items.filter((x) => x.gain !== null && x.gain >= SITES.growUsers && x.gain * 100 >= (x.users - x.gain) * set.grow).sort((a, b) => b.gain! - a.gain!).slice(0, n),
  };
}

export function sitePanel(whole: SiteWhole, extra: SiteExtra, typed: string, coverage: Coverage, set: SiteSet, now = Date.now()): SitePanel {
  const { row, items } = whole, chances = chancesOf(items, extra, set, now), { top, chances: most } = SITES.panel;
  return {
    asked: hostIn(typed) ?? typed.trim().slice(0, 100), facts: row && items.length ? siteFacts(row, items, set, now) : null, top: items.slice(0, top),
    chances: chances.slice(0, most), more: Math.max(0, chances.length - most), news: newsOf(items, set, now), coverage,
  };
}
