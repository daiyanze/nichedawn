/**
 * Extensions by the website they are made for, as their manifests say it: the sites an extension asks for, or runs on. The daily job
 * (scripts/sites.ts, sitesmake.ts) counts them into D1 tables, so that no page walks the store: `sites`, one row of numbers for each
 * site, and `site_items`, the extensions of each, packed, and `site_gone`, the ones that left the store lately. One that asks for every site is made for none, and is not counted anywhere.
 * What depends on taste is left to the reading: the conditions an administrator sets (siteset.ts).
 *
 * The scan has kept manifests since 2026-12-22 and reads the whole store in about two weeks. Until enough of it is read (SiteSet.ready)
 * a site with few extensions may only be one whose extensions are not read yet, so the list of such sites stays shut.
 */
import { SITES } from "./config";
import { listPage, type ListAnswer } from "./lists";
import { missingTable, type Db } from "./items";
import type { SiteSet } from "./me";
import { recentSince } from "./namecounts";
import { hostIn } from "./sitehost";

/** An extension of a site. before: its users about SITES.growDays ago, null when it was read once only. */
export type SiteTuple = [id: string, name: string, users: number, created: string, updated: string, before: number | null];
/** One site. parent: the site a subdomain belongs to. parts: the subdomains that extensions ask for by name, with how many do. top*: the biggest extension. own: that one is the site's own. pubs: how many publishers. */
export interface SiteCount { site: string; n: number; users: number; recent: number; pubs: number; own: boolean; top: string; topName: string; topUsers: number; parent: string | null; parts: [string, number][] }

export const SITES_SCHEMA = `CREATE TABLE IF NOT EXISTS sites (site TEXT PRIMARY KEY, n INTEGER, users INTEGER, recent INTEGER, pubs INTEGER, own INTEGER, top TEXT, top_name TEXT, top_users INTEGER, parent TEXT, parts TEXT, alias TEXT, mark TEXT) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS site_items (site TEXT, part INTEGER, items TEXT, PRIMARY KEY (site, part)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS site_gone (site TEXT, id TEXT, name TEXT, users INTEGER, day TEXT, PRIMARY KEY (site, id)) WITHOUT ROWID;`;

// ---------------------------------------------------------------- what was typed

/** A host in the letters the store writes it in. */
const ascii = (host: string) => { try { return new URL(`http://${host}`).hostname; } catch { return host; } };
/** The host itself, then the ones it lies under: mail.google.com, google.com. */
export const above = (host: string) => { const p = host.split("."); return p.slice(0, -1).map((_, i) => p.slice(i).join(".")); };

// ---------------------------------------------------------------- the answers

/** How much of the store has been read. ready: enough to say that a site has few extensions. */
export interface Coverage { read: number; store: number; day: string | null; ready: boolean; at: number }
export interface SiteItem { id: string; name: string; users: number; gain: number | null; created: string; updated: string }
/** A site with its numbers. growing: of the ones read twice, how many gained users. stale: days without an update, null when the biggest is not old. */
export interface SiteFacts {
  site: string; n: number; users: number; recent: number; growing: number; again: number; growDays: number;
  /** users of the biggest, of the next four and of the others */
  share: [number, number, number];
  top: SiteItem; stale: number | null; parts: [string, number][]; parent: string | null;
}
export interface SiteAnswer extends ListAnswer<SiteItem> { coverage: Coverage; facts: SiteFacts | null; asked: string; near: Suggested[] }
export interface BoardRow { site: string; n: number; users: number; recent: number; top: string; topName: string; share: number }
export type SiteView = "used" | "few";
export interface SitesAnswer extends ListAnswer<BoardRow> { coverage: Coverage; view: SiteView; set: Pick<SiteSet, "users" | "most"> }
export interface Suggested { site: string; n: number }

const rows = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const live = "n > 0 AND site <> ''";

export async function coverageOf(db: Db, set: SiteSet): Promise<Coverage> {
  const [r] = await rows<{ read: number; store: number; day: string }>(db, "SELECT n AS read, users AS store, top AS day FROM sites WHERE site = ''");
  return { read: r?.read ?? 0, store: r?.store ?? 0, day: r?.day ?? null, ready: !!r?.store && r.read * 100 >= r.store * set.ready, at: set.ready };
}

/** Sites that begin with what was typed, the ones with the most users first. */
export async function suggestSites(db: Db, typed: string, skip: string[] = [], limit = SITES.suggest): Promise<Suggested[]> {
  const s = hostIn(typed) ?? typed.trim().toLowerCase().replace(/^[a-z*]+:\/\//, "").replace(/^www\./, "");
  if (s.length < 2 || s.length > 60 || !/^[\p{L}\p{N}.-]+$/u.test(s)) return [];
  // what nobody opens (SiteSet.skip) is offered only once it is typed whole
  const got = await rows<Suggested>(db, `SELECT site, n FROM sites WHERE site >= ?1 AND site < ?2 AND ${live} ORDER BY users DESC, site LIMIT ${limit * 4}`, s, `${s}\uffff`);
  return got.filter((x) => x.site === s || !skip.some((k) => x.site === k || x.site.endsWith(`.${k}`))).slice(0, limit);
}

/** Taken off the site at their publisher's wish since the last count: the packed lists still have them. */
export const removedIds = async (db: Db) => new Set(await rows<{ id: string }>(db, "SELECT id FROM removed").catch((e) => { if (missingTable(e)) return []; throw e; }).then((r) => r.map((x) => x.id)));

interface SiteRow { site: string; n: number; parent: string | null; parts: string | null; alias: string | null }
/** The row of what was typed: the host, else what it lies under, else the first site that begins with the word. */
async function find(db: Db, typed: string): Promise<SiteRow | null> {
  const host = hostIn(typed), word = typed.trim().toLowerCase();
  const names = host ? above(ascii(host)) : /^[\p{L}\p{N}-]+$/u.test(word) ? [`${word}.com`] : [];
  if (!names.length) return null;
  const got = await rows<SiteRow>(db, `SELECT site, n, parent, parts, alias FROM sites WHERE site IN (${names.map(() => "?").join(",")})`, ...names);
  const row = names.map((n) => got.find((r) => r.site === n)).find(Boolean);
  if (row?.alias) return (await rows<SiteRow>(db, "SELECT site, n, parent, parts, alias FROM sites WHERE site = ?", row.alias))[0] ?? null;
  if (row || host) return row ?? null;
  const [first] = await suggestSites(db, word, [], 1);
  return first ? find(db, first.site) : null;
}

export const daysTo = (day: string, now: number) => Math.floor((now - Date.parse(day)) / 864e5);

/** The numbers of a site, out of its extensions with the biggest first. */
export function siteFacts(row: Pick<SiteRow, "site" | "parent" | "parts">, items: SiteItem[], set: SiteSet, now = Date.now()): SiteFacts {
  const users = items.reduce((s, x) => s + x.users, 0), top = items[0], next = items.slice(1, 5).reduce((s, x) => s + x.users, 0), since = recentSince(now), again = items.filter((x) => x.gain !== null);
  const old = top.updated ? daysTo(top.updated, now) : 0;
  return {
    site: row.site, n: items.length, users, recent: items.filter((x) => x.created >= since).length, again: again.length, growDays: SITES.growDays,
    growing: again.filter((x) => x.gain! >= SITES.growUsers && x.gain! * 100 >= (x.users - x.gain!) * set.grow).length,
    share: [top.users, next, users - top.users - next], top, stale: old >= set.stale ? old : null,
    parts: row.parts ? (JSON.parse(row.parts) as [string, number][]) : [], parent: row.parent,
  };
}

export interface SiteWhole { row: Omit<SiteRow, "alias" | "n"> | null; items: SiteItem[]; near: Suggested[] }
/** All of a site's extensions, for the Worker to keep and page (index.ts). */
export async function readSite(db: Db, typed: string): Promise<SiteWhole> {
  const row = await find(db, typed);
  if (!row || !row.n) return { row: null, items: [], near: await suggestSites(db, (hostIn(typed) ?? typed).split(".")[0]) };
  const [parts, off] = await Promise.all([rows<{ items: string }>(db, "SELECT items FROM site_items WHERE site = ? ORDER BY part", row.site), removedIds(db)]);
  const items = parts.flatMap((p) => JSON.parse(p.items) as SiteTuple[]).filter(([id]) => !off.has(id)).map(([id, name, users, created, updated, before]): SiteItem => ({ id, name, users, created, updated, gain: before === null ? null : users - before }));
  return { row: { site: row.site, parent: row.parent, parts: row.parts }, items: items.sort((a, b) => b.users - a.users), near: [] };
}

export async function sitePage({ row, items, near }: SiteWhole, asked: string, coverage: Coverage, set: SiteSet, p: URLSearchParams, now = Date.now()): Promise<SiteAnswer> {
  const page = await listPage<SiteItem>(items, { name: ["text", (x) => x.name], users: ["num", (x) => x.users], gain: ["num", (x) => x.gain], created: ["date", (x) => x.created], updated: ["date", (x) => x.updated] }, p, "users");
  return { ...page, coverage, asked: hostIn(asked) ?? asked.trim().slice(0, 100), near, facts: row && items.length ? siteFacts(row, items, set, now) : null };
}

/** Every site that people's extensions of two publishers or more ask for. */
export async function readBoard(db: Db): Promise<(BoardRow & { own: number })[]> {
  const off = await removedIds(db);
  return (await rows<Omit<BoardRow, "share"> & { own: number; topUsers: number }>(db, `SELECT site, n, users, recent, own, top, top_name AS topName, top_users AS topUsers FROM sites WHERE ${live} AND parent IS NULL AND pubs >= ${SITES.publishers} AND users >= ${SITES.floor.users} ORDER BY users DESC, site`))
    .map(({ topUsers, ...r }) => ({ ...r, ...(off.has(r.top) && { top: "", topName: "" }), share: r.users ? Math.round((topUsers / r.users) * 100) : 0 }));
}

const skipped = (site: string, set: SiteSet) => set.skip.includes(site);
/** The ones many people use and few extensions are made for. A site whose biggest extension is its own is not one: whoever comes there meets its owner. */
export const fewSites = <R extends BoardRow & { own: number }>(all: R[], set: SiteSet) => all.filter((r) => r.users >= set.users && r.n <= set.most && !r.own && !skipped(r.site, set));

export async function boardPage(all: (BoardRow & { own: number })[], coverage: Coverage, set: SiteSet, p: URLSearchParams): Promise<SitesAnswer> {
  const view: SiteView = p.get("view") === "few" && coverage.ready ? "few" : "used";
  const list = (view === "few" ? fewSites(all, set) : all.filter((r) => !skipped(r.site, set))).map(({ own: _, ...r }) => r);
  const page = await listPage<BoardRow>(list, { site: ["text", (r) => r.site], users: ["num", (r) => r.users], n: ["num", (r) => r.n], top: ["text", (r) => r.topName], share: ["num", (r) => r.share], recent: ["num", (r) => r.recent] }, p, "users");
  return { ...page, coverage, view, set: { users: set.users, most: set.most } };
}
