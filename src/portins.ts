/**
 * The other way of Port gaps: extensions that people use on Firefox while the Chrome store has none like them, for whoever
 * makes one for Chrome. Compared by extension, not by term: a term of the Chrome scan has Chrome extensions by definition.
 *
 * The daily job (scripts/portins.ts) leaves out what
 *   - has a name that cannot be compared (no Latin letters: toks() reads no others),
 *   - needs something Chrome does not have (FIREFOX_ONLY) or a program on the computer,
 *   - is in a category that is off limits, or only changes the search engine,
 * and notes of every other one, in the table port_items, what Chrome has: how many users the biggest extension of its name or its maker's
 * website has, and the ones that describe themselves alike. Which of them the list then shows (readPortIns) is up to the conditions an
 * administrator sets (portset.ts).
 * What is left is a lead, not a proof: the same job can be done on Chrome in other words, so the nearest one is shown.
 * No requests here, so it can be tested.
 */
import { toks } from "./check";
import { OFF_LIMITS, PORT_IN, PORT_SET } from "./config";
import type { Db } from "./items";
import { has } from "./judge";
import type { PortSet } from "./me";
import { ownHost, product } from "./twin";

export interface FirefoxItem { id: string; slug: string; name: string; summary: string; users: number; rating: number | null; ratings: number | null; updated: string | null; site: string | null; perms: string[] }
export interface ChromeItem { id: string; name: string | null; users: number; site: string | null; summary: string | null }

/** same: it asks for nothing Chrome lacks. blocking: it holds up requests, which on Chrome takes fixed rules (declarativeNetRequest). */
export type PortWay = "same" | "blocking";
export interface PortIn {
  id: string; slug: string; name: string; summary: string; users: number; rating: number | null; ratings: number | null; updated: string | null;
  way: PortWay;
  /** the Chrome extension that describes itself most alike, if any comes near */
  near_id: string | null; near: string | null; near_users: number | null;
}
/** A Chrome extension that describes itself alike, in percent. */
export type Near = [id: string, name: string, users: number, alike: number];
/** What the daily job notes of a Firefox extension. */
export interface PortItem extends Omit<PortIn, "near_id" | "near" | "near_users"> {
  /** users of the biggest Chrome extension with its name or its website; null: there is none */
  same_users: number | null;
  /** the ones alike, the most alike first, and after it only bigger ones: no other can make a difference to a condition */
  nears: Near[];
}

/**
 * Permissions of Firefox that Chrome does not have, from MDN's browser-compat-data 8.1.14 (webextensions.manifest.permissions, chrome:
 * false), without the ones that Chrome has under another name (menus) or does not need (devtools, search). dns is only in Chrome's
 * development channel. nativeMessaging is in both, but such an extension is one half of a program.
 */
const FIREFOX_ONLY = /^(browserSettings|captivePortal|contextualIdentities|dns|find|menus\.overrideContext|mozillaAddons|pkcs11|tabHide|theme|webRequestFilterResponse(\..+)?|nativeMessaging)$/;

export const portWay = (perms: string[]): PortWay | null => (perms.some((p) => FIREFOX_ONLY.test(p)) ? null : perms.includes("webRequestBlocking") ? "blocking" : "same");

const says = (x: { name: string; summary: string }, words: string[]) => has(`${x.name} ${x.summary}`, words).length > 0;
const offLimits = (x: FirefoxItem) => /\bsearch$/i.test(x.name.trim()) || says(x, OFF_LIMITS);

const one = (w: string) => (w.length > 3 ? w.replace(/s$/, "") : w);
const split = (s: string | null) => toks(s).flatMap((w) => w.split(".")).filter(Boolean).map(one);
/** Words of a name that do not tell one product from another. */
const PLAIN = new Set("the a an and or for to of in on at by with your you from is it my firefox mozilla chrome google addon add extension official free pro plus lite com net org tv".split(" "));
/** The words that name the product: "Keepa.com - Amazon Price Tracker" is keepa. */
const nameWords = (name: string | null) => [...new Set(product(name ?? "").split(" ").flatMap((w) => w.split(".")).map(one).filter((w) => w && !PLAIN.has(w)))];

/** Words that most descriptions have. */
const COMMON = new Set("the a an and or for to of in on at by with your you from is it this that as be are can will all any add adds addon extension extensions firefox mozilla chrome google browser web site website websites page pages allows allow lets let easily easy simple free best tool use using not no new when into which via more has have its my make".split(" "));
const stem = (w: string) => w.replace(/ies$/, "y").replace(/(ing|ers|er|ed|es|s)$/, (m, _g, at: number) => (at >= 4 ? "" : m));
const meaning = (s: string | null) => split(s).filter((w) => !COMMON.has(w)).map(stem).filter((w) => w.length > 1 && !/^\d+$/.test(w));

/** Compares texts by the words they share, the rare ones counting for more and those of the name double (tf-idf, cosine). */
function likeness(all: ChromeItem[]) {
  const texts = all.map((c) => ({ name: new Set(meaning(c.name)), words: new Set([...meaning(c.name), ...meaning(c.summary)]) }));
  const seen = new Map<string, number>();
  for (const t of texts) for (const w of t.words) seen.set(w, (seen.get(w) ?? 0) + 1);
  const weigh = (name: Set<string>, words: Set<string>) => {
    const v = [...words].map((w) => [w, Math.log((all.length + 1) / ((seen.get(w) ?? 0) + 1)) * (name.has(w) ? 2 : 1)] as const);
    const long = Math.sqrt(v.reduce((s, [, x]) => s + x * x, 0)) || 1;
    return v.map(([w, x]) => [w, x / long] as const);
  };
  const by = new Map<string, [number, number][]>();
  texts.forEach((t, i) => { for (const [w, x] of weigh(t.name, t.words)) (by.get(w) ?? by.set(w, []).get(w)!).push([i, x]); });
  /** The ones that share two words or more, the most alike first. */
  return (x: { name: string; summary: string }) => {
    const name = new Set(meaning(x.name)), sums = new Map<number, [number, number]>();
    for (const [w, v] of weigh(name, new Set([...name, ...meaning(x.summary.slice(0, PORT_IN.summary))])))
      for (const [i, u] of by.get(w) ?? []) { const s = sums.get(i) ?? [0, 0]; sums.set(i, [s[0] + v * u, s[1] + 1]); }
    return [...sums].filter(([, [, n]]) => n > 1).map(([i, [s]]) => ({ item: all[i], like: s })).sort((a, b) => b.like - a.like);
  };
}

/** What Chrome has next to each Firefox extension that could be made for it. `chrome`: the ones there with PORT_SET.floor.chrome users or more. */
export function portItems(firefox: FirefoxItem[], chrome: ChromeItem[]): PortItem[] {
  const near = likeness(chrome), names = chrome.map((c) => nameWords(c.name));
  /** the users of the biggest one under each website, and under each name written as one word */
  const sites = new Map<string, number>(), joined = new Map<string, number>(), having = new Map<string, number[]>();
  const most = (m: Map<string, number>, k: string | null, users: number) => { if (k) m.set(k, Math.max(users, m.get(k) ?? 0)); };
  chrome.forEach((c, i) => {
    most(sites, ownHost(c.site), c.users); most(joined, names[i].join(""), c.users);
    for (const w of new Set(split(c.name))) (having.get(w) ?? having.set(w, []).get(w)!).push(i);
  });
  const sameUsers = (words: string[], host: string | null) => {
    const found = [joined.get(words.join("")), host ? sites.get(host) : undefined];
    const [first, ...rest] = words.map((w) => having.get(w) ?? []).sort((a, b) => a.length - b.length), sets = rest.map((r) => new Set(r));
    for (const i of first) if (sets.every((s) => s.has(i))) found.push(chrome[i].users);
    // "NoScript" for "NoScript Security Suite": all of the Chrome name is in this one, and a word of it is rare enough to be a name
    for (const w of words) { const at = having.get(w) ?? []; if (at.length < PORT_IN.rare) for (const i of at) if (names[i].length > 0 && names[i].every((v) => words.includes(v))) found.push(chrome[i].users); }
    const users = found.filter((n) => n !== undefined);
    return users.length ? Math.max(...users) : null;
  };
  const out: PortItem[] = [];
  for (const x of firefox) {
    const words = nameWords(x.name), way = portWay(x.perms);
    if (x.users < PORT_SET.floor.users || !way || words.join("").length < 3 || offLimits(x)) continue;
    const nears: Near[] = [];
    for (const { item, like } of near(x)) {
      const alike = Math.floor(like * 100);
      if (alike < PORT_SET.floor.alike) break;
      if (!nears.length || item.users > nears.at(-1)![2]) nears.push([item.id, (item.name ?? "").slice(0, 200), item.users, alike]);
    }
    out.push({ id: x.id, slug: x.slug, name: x.name, summary: x.summary.slice(0, PORT_IN.summary), users: x.users, rating: x.rating, ratings: x.ratings, updated: x.updated, way, same_users: sameUsers(words, ownHost(x.site)), nears });
  }
  return out.sort((a, b) => b.users - a.users);
}

/** The ones that pass for missing on Chrome under these conditions. */
export function portIns(items: PortItem[], set: PortSet["chrome"] = PORT_SET.first.chrome): PortIn[] {
  const pass = (x: PortItem) => x.users >= set.users && (x.same_users ?? 0) < set.sameUsers && (set.blocking || x.way !== "blocking")
    && !x.nears.some(([, , users, alike]) => alike >= set.alike && users >= set.alikeUsers) && !set.skip.includes(x.slug.toLowerCase()) && !says(x, set.words);
  return items.filter(pass).map(({ same_users: _, nears: [n], ...x }) => ({ ...x, near_id: n?.[0] ?? null, near: n?.[1] ?? null, near_users: n?.[2] ?? null }));
}

// ---------------------------------------------------------------- D1

const lit = (v: unknown) => (v === null || v === undefined || v === "" ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replaceAll("'", "''")}'`);

/** One page of the Chrome extensions to compare with, by id. The + keeps to the order of the ids, so a page reads its own rows only. */
export const chromePageSql = (after: string, limit: number = PORT_IN.perPage) =>
  `SELECT id, name, users, site, substr(summary, 1, ${PORT_IN.summary}) AS summary FROM items WHERE id > '${after.replace(/[^a-p]/g, "")}' AND +users >= ${PORT_SET.floor.chrome} AND id NOT IN (SELECT id FROM items_gone) ORDER BY id LIMIT ${limit}`;

const COLS = ["id", "slug", "name", "summary", "users", "rating", "ratings", "updated", "way", "same_users", "nears"] as const;
export const PORT_ITEMS_SCHEMA = `CREATE TABLE IF NOT EXISTS port_items (day TEXT, id TEXT PRIMARY KEY, slug TEXT, name TEXT, summary TEXT, users INTEGER, rating REAL, ratings INTEGER,
  updated TEXT, way TEXT, same_users INTEGER, nears TEXT);`;

/** SQL that puts a day's extensions in the place of the ones before. port_ins is what the staging site had before there were conditions to set. */
export function portItemsSql(day: string, items: PortItem[]): string {
  const sql = [PORT_ITEMS_SCHEMA, "DROP TABLE IF EXISTS port_ins;", "DELETE FROM port_items;"];
  for (let i = 0; i < items.length; i += 50)
    sql.push(`INSERT INTO port_items (day, ${COLS.join(", ")}) VALUES\n${items.slice(i, i + 50).map((r) => `(${[day, ...COLS.map((c) => (c === "nears" ? (r.nears.length ? JSON.stringify(r.nears) : null) : r[c]))].map(lit).join(",")})`).join(",\n")};`);
  return sql.join("\n");
}

export interface PortIns { day: string | null; rows: PortIn[] }
export async function readPortIns(db: Db, set: PortSet["chrome"] = PORT_SET.first.chrome): Promise<PortIns> {
  const [{ results }, days] = await Promise.all([
    db.prepare(`SELECT ${COLS.join(", ")} FROM port_items WHERE users >= ? AND coalesce(same_users, 0) < ? ORDER BY users DESC, id`).bind(set.users, set.sameUsers).all<Omit<PortItem, "nears" | "summary"> & { nears: string | null; summary: string | null }>(),
    db.prepare("SELECT max(day) AS day FROM port_items").bind().all<{ day: string | null }>(),
  ]);
  return { day: days.results[0]?.day ?? null, rows: portIns(results.map((r) => ({ ...r, summary: r.summary ?? "", nears: r.nears ? (JSON.parse(r.nears) as Near[]) : [] })), set) };
}
