/**
 * Works out which websites every extension is made for, for the tables of sites.ts. Only the daily job imports this: the list of public suffixes
 * (tldts) is too big for the Worker. No requests here, so it can be tested.
 */
import { getDomain, getPublicSuffix } from "tldts";
import { siteAccess } from "../web/lib/perms";
import { GAP, SITES } from "./config";
import { recentSince } from "./namecounts";
import { SITES_SCHEMA, type SiteCount, type SiteTuple } from "./sites";
import { ownHost } from "./twin";

/** An extension as D1 has it. hosts: a JSON list. before: its users some weeks ago, null when it was read once only. */
export interface Asking { id: string; name: string | null; users: number | null; created: string | null; updated: string | null; publisher: string | null; site: string | null; hosts: string | null; before: number | null }
export interface SiteFull extends SiteCount { items: SiteTuple[] }
/** alias: other addresses of a site (google.de), by the name it is counted under. read: how many extensions were looked at. */
export interface SiteTally { sites: Map<string, SiteFull>; alias: Map<string, string>; read: number }

const domain = (host: string) => getDomain(host, { allowPrivateDomains: true, validateHostname: false, detectIp: true });
/** What a program asks and nobody opens: api.example.com, not api.com. */
const BEHIND = /^(api|apis|cdn|static|assets|img|images|auth|login|accounts|oauth|graph|gateway|backend|ws|wss)\d*(-[^.]*)?\..+\./;

/** The hosts an extension names, without the ones that are no page: null when it asks for every site. */
export function hostsOf(hosts: string | null): string[] | null {
  let list: unknown;
  try { list = JSON.parse(hosts ?? "[]"); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const { all, sites } = siteAccess(list.filter((h): h is string => typeof h === "string").filter((h) => !/^(file|chrome|ftp)/.test(h)));
  if (all) return null;
  return [...new Set(sites.map((h) => h.toLowerCase().replace(/:.*$/, "").replace(/^\*\./, "").replace(/^(www|m)\./, "")))].filter((h) => h && !h.includes("*") && !BEHIND.test(h));
}

/** The part of a site before its public suffix: google of google.co.uk. */
const label = (site: string) => { const end = getPublicSuffix(site, { allowPrivateDomains: true, validateHostname: false }); return end ? site.slice(0, -end.length - 1) : site; };

/** The country addresses of a site count as the site: label.xx is label.com where at least half of the extensions that ask for it ask for label.com as well. */
function aliases(all: Set<string>[]): Map<string, string> {
  const n = new Map<string, number>(), both = new Map<string, number>(), main = new Map<string, string>();
  for (const sites of all) for (const s of sites) {
    n.set(s, (n.get(s) ?? 0) + 1);
    let to = main.get(s);
    if (to === undefined) { to = `${label(s)}.com`; main.set(s, to); }
    if (to !== s && sites.has(to)) both.set(s, (both.get(s) ?? 0) + 1);
  }
  return new Map([...both].filter(([s, k]) => k * 2 >= n.get(s)!).map(([s]) => [s, main.get(s)!]));
}

/** `wide`: an extension that names more sites than this is made for none of them. */
export function tallySites(items: Iterable<Asking>, wide = SITES.first.wide, now = Date.now()): SiteTally {
  const asked: { x: Asking; hosts: string[]; sites: Set<string> }[] = [], since = recentSince(now);
  let read = 0;
  for (const x of items) {
    read++;
    const hosts = hostsOf(x.hosts);
    if (!hosts?.length) continue;
    const sites = new Set(hosts.map(domain).filter((s): s is string => !!s));
    if (sites.size) asked.push({ x, hosts, sites });
  }
  const alias = aliases(asked.map((a) => a.sites)), out = new Map<string, SiteFull>(), makers = new Map<string, Set<string>>(), subs = new Map<string, Map<string, number>>();
  const add = (site: string, parent: string | null, x: Asking) => {
    const s = out.get(site) ?? out.set(site, { site, n: 0, users: 0, recent: 0, pubs: 0, own: false, top: "", topName: "", topUsers: -1, parent, parts: [], items: [] }).get(site)!, users = x.users ?? 0, name = (x.name ?? x.id).slice(0, 100);
    s.n++; s.users += users;
    if ((x.created ?? "") >= since) s.recent++;
    // one without a publisher counts as one of its own
    (makers.get(site) ?? makers.set(site, new Set()).get(site)!).add(x.publisher ?? x.id);
    if (users > s.topUsers) { s.top = x.id; s.topName = name; s.topUsers = users; const home = ownHost(x.site); s.own = !!home && domain(home) === (parent ?? site); }
    s.items.push([x.id, name, users, x.created ?? "", x.updated ?? "", x.before]);
  };
  for (const { x, hosts, sites } of asked) {
    const named = new Set([...sites].map((s) => alias.get(s) ?? s));
    if (named.size > wide) continue;
    for (const s of named) add(s, null, x);
    for (const h of hosts) { const d = domain(h); if (d && d !== h && !alias.has(d)) { const m = subs.get(d) ?? subs.set(d, new Map()).get(d)!; m.set(h, (m.get(h) ?? 0) + 1); } }
  }
  const kept = new Map([...subs].map(([d, m]) => [d, [...m].filter(([, n]) => n >= SITES.partLeast).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, SITES.parts)] as const));
  for (const { x, hosts, sites } of asked) {
    if (new Set([...sites].map((s) => alias.get(s) ?? s)).size > wide) continue;
    for (const h of hosts) { const d = domain(h); if (d && d !== h && kept.get(d)?.some(([k]) => k === h)) add(h, d, x); }
  }
  for (const s of out.values()) {
    s.pubs = makers.get(s.site)!.size; s.parts = s.parent ? [] : kept.get(s.site) ?? []; s.topUsers = Math.max(0, s.topUsers);
    s.items.sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : 1));
  }
  return { sites: out, alias: new Map([...alias].filter(([, to]) => out.has(to))), read };
}

/** An extension that left the store. */
export interface Left { id: string; name: string | null; users: number; day: string; hosts: string | null }
/** The websites each one was made for, by the same rules, under the names this count gives them. */
export function goneSites(left: Left[], alias: Map<string, string>, wide = SITES.first.wide): { site: string; x: Left }[] {
  return left.flatMap((x) => {
    const sites = new Set((hostsOf(x.hosts) ?? []).map(domain).filter((s): s is string => !!s).map((s) => alias.get(s) ?? s));
    return sites.size > wide ? [] : [...sites].map((site) => ({ site, x }));
  });
}

// ---------------------------------------------------------------- D1

/** The extensions a page at a time, by id: those whose manifest was read, without the ones that left the store. `since`: the day the growth is counted from. */
export const askingPageSql = (after: string, since: string, limit: number = SITES.perPage) => `SELECT d.id, i.name, i.users, i.created, i.updated, i.publisher, i.site, CASE WHEN d.hosts LIKE '%<all_urls>%' THEN '["<all_urls>"]' ELSE d.hosts END AS hosts,
  CASE WHEN d.hosts = '[]' OR d.hosts LIKE '%<all_urls>%' OR (SELECT min(day) FROM users WHERE id = d.id) >= i.read THEN NULL ELSE coalesce((SELECT users FROM users WHERE id = d.id AND day <= '${since}' ORDER BY day DESC LIMIT 1), (SELECT users FROM users WHERE id = d.id ORDER BY day LIMIT 1)) END AS before
  FROM details d JOIN items i ON i.id = d.id WHERE d.id > '${after.replace(/[^a-p]/g, "")}' AND d.hosts IS NOT NULL AND d.id NOT IN (SELECT id FROM items_gone) ORDER BY d.id LIMIT ${limit}`;
/** The bigger ones that left since a day. */
export const leftSql = (since: string) => `SELECT g.id, i.name, i.users, g.day, d.hosts FROM items_gone g JOIN items i ON i.id = g.id JOIN details d ON d.id = g.id WHERE g.day >= '${since}' AND i.users >= ${GAP.minUsers} AND d.hosts IS NOT NULL AND d.hosts <> '[]' ORDER BY g.id`;
export const STORE_SIZE_SQL = "SELECT count(*) AS n FROM items WHERE id NOT IN (SELECT id FROM items_gone)";
export const MARKS_SQL = "SELECT site, mark FROM sites WHERE site <> ''";

const lit = (v: string | number | null) => (v === null || v === "" ? "NULL" : typeof v === "number" ? String(v) : `'${v.replaceAll("'", "''")}'`);
const size = (s: string) => Buffer.byteLength(s);

/** Rows as statements that D1 takes: it refuses one of more than 100,000 bytes. */
function* inserts(head: string, all: Iterable<string>): Generator<string> {
  let part: string[] = [], bytes = 0;
  for (const r of all) {
    if (part.length && bytes + size(r) > SITES.bytes) { yield `${head} ${part.join(",")};`; part = []; bytes = 0; }
    part.push(r); bytes += size(r) + 1;
  }
  if (part.length) yield `${head} ${part.join(",")};`;
}
/** A site's extensions as JSON lists, each short enough for a statement of its own. */
function pack(items: SiteTuple[]): string[] {
  const out: string[] = [];
  let part: string[] = [], bytes = 0;
  for (const x of items) {
    const s = JSON.stringify(x), n = size(s.replaceAll("'", "''")) + 1;
    if (part.length && bytes + n > SITES.bytes) { out.push(`[${part.join(",")}]`); part = []; bytes = 0; }
    part.push(s); bytes += n;
  }
  out.push(`[${part.join(",")}]`);
  return out;
}

/** SQL that makes the tables hold this count. `had`: the mark of each site they hold now. Only what changed is written, as a written row costs a thousand times a read one. */
export function sitesSql({ sites, alias, read }: SiteTally, had: Map<string, string | null>, store: number, day: string): string[] {
  const row = new Map<string, { mark: string; sql: string; packed: string[] }>();
  for (const s of sites.values()) {
    const packed = pack(s.items), parts = s.parts.length ? JSON.stringify(s.parts) : null, own = s.own ? 1 : 0, mark = Bun.hash([s.n, s.users, s.recent, s.pubs, own, s.parent, parts, ...packed].join("|")).toString(36);
    row.set(s.site, { mark, packed, sql: `(${[s.site, s.n, s.users, s.recent, s.pubs, own, s.top, s.topName, s.topUsers, s.parent, parts, null, mark].map(lit).join(",")})` });
  }
  for (const [from, to] of alias) if (!row.has(from)) row.set(from, { mark: `=${to}`, packed: [], sql: `(${[from, 0, 0, 0, 0, 0, null, null, 0, null, null, to, `=${to}`].map(lit).join(",")})` });
  const put = [...row].filter(([s, r]) => had.get(s) !== r.mark), drop = [...had.keys()].filter((s) => !row.has(s)), again = [...put.filter(([s]) => had.has(s)).map(([s]) => s), ...drop];
  const out = [SITES_SCHEMA];
  for (let i = 0; i < again.length; i += 200) out.push(`DELETE FROM site_items WHERE site IN (${again.slice(i, i + 200).map(lit).join(",")});`);
  for (let i = 0; i < drop.length; i += 200) out.push(`DELETE FROM sites WHERE site IN (${drop.slice(i, i + 200).map(lit).join(",")});`);
  out.push(...inserts("INSERT INTO site_items (site, part, items) VALUES", (function* () { for (const [s, r] of put) for (const [k, x] of r.packed.entries()) yield `(${lit(s)},${k},${lit(x)})`; })()));
  out.push(...inserts("INSERT OR REPLACE INTO sites (site, n, users, recent, pubs, own, top, top_name, top_users, parent, parts, alias, mark) VALUES", put.map(([, r]) => r.sql)));
  // last: a half-written count does not pass for one of this day
  out.push(`INSERT OR REPLACE INTO sites (site, n, users, top) VALUES ('', ${read}, ${store}, ${lit(day)});`);
  return out;
}

/** site_gone as it is now: few rows, written anew. */
export const goneSql = (all: ReturnType<typeof goneSites>): string[] => ["DELETE FROM site_gone;", ...inserts("INSERT INTO site_gone (site, id, name, users, day) VALUES", all.map(({ site, x }) => `(${[site, x.id, (x.name ?? x.id).slice(0, 100), x.users, x.day].map(lit).join(",")})`))];
