/**
 * The other way of Port gaps: extensions that people use on Firefox while the Chrome store has none like them, for whoever
 * makes one for Chrome. Compared by extension, not by term: a term of the Chrome scan has Chrome extensions by definition.
 *
 * Out of the Firefox extensions with PORT_IN.minUsers users this leaves out, in this order, what
 *   - has a name that cannot be compared (no Latin letters: toks() reads no others),
 *   - needs something Chrome does not have (FIREFOX_ONLY) or a program on the computer,
 *   - is in a category that is off limits, or only changes the search engine,
 *   - is on Chrome already: the same name, a name that is a part of this one, or another extension of the same website,
 *   - has a Chrome extension with users that describes itself alike.
 * What is left is a lead, not a proof: the same job can be done on Chrome in other words, so the nearest one is shown.
 *
 * scripts/portins.ts works it out once a day into the table port_ins. No requests here, so it can be tested.
 */
import { toks } from "./check";
import { OFF_LIMITS, PORT_IN } from "./config";
import type { Db } from "./items";
import { has } from "./judge";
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

/**
 * Permissions of Firefox that Chrome does not have, from MDN's browser-compat-data 8.1.14 (webextensions.manifest.permissions, chrome:
 * false), without the ones that Chrome has under another name (menus) or does not need (devtools, search). dns is only in Chrome's
 * development channel. nativeMessaging is in both, but such an extension is one half of a program.
 */
const FIREFOX_ONLY = /^(browserSettings|captivePortal|contextualIdentities|dns|find|menus\.overrideContext|mozillaAddons|pkcs11|tabHide|theme|webRequestFilterResponse(\..+)?|nativeMessaging)$/;

export const portWay = (perms: string[]): PortWay | null => (perms.some((p) => FIREFOX_ONLY.test(p)) ? null : perms.includes("webRequestBlocking") ? "blocking" : "same");

const offLimits = (x: FirefoxItem) => PORT_IN.skip.includes(x.slug) || /\bsearch$/i.test(x.name.trim()) || has(`${x.name} ${x.summary}`, [...OFF_LIMITS, ...PORT_IN.off]).length > 0;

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

/** The Firefox extensions that Chrome has nothing like, the biggest first. `chrome`: the ones there with PORT_IN.chromeUsers users or more. */
export function portIns(firefox: FirefoxItem[], chrome: ChromeItem[]): PortIn[] {
  const near = likeness(chrome), sites = new Set(chrome.map((c) => ownHost(c.site)).filter(Boolean));
  const names = chrome.map((c) => nameWords(c.name)), joined = new Set(names.map((n) => n.join("")));
  const having = new Map<string, number[]>();
  chrome.forEach((c, i) => { for (const w of new Set(split(c.name))) (having.get(w) ?? having.set(w, []).get(w)!).push(i); });
  const taken = (words: string[]) => {
    if (joined.has(words.join(""))) return true;
    const [first, ...rest] = words.map((w) => having.get(w) ?? []).sort((a, b) => a.length - b.length), sets = rest.map((r) => new Set(r));
    if (first.some((i) => sets.every((s) => s.has(i)))) return true;
    // "NoScript" for "NoScript Security Suite": all of the Chrome name is in this one, and a word of it is rare enough to be a name
    return words.some((w) => { const at = having.get(w) ?? []; return at.length < PORT_IN.rare && at.some((i) => names[i].length > 0 && names[i].every((v) => words.includes(v))); });
  };
  const out: PortIn[] = [];
  for (const x of firefox) {
    const words = nameWords(x.name), way = portWay(x.perms), host = ownHost(x.site);
    if (x.users < PORT_IN.minUsers || !way || words.join("").length < 3 || offLimits(x) || taken(words) || (host && sites.has(host))) continue;
    const like = near(x);
    if (like.some((n) => n.like >= PORT_IN.alike && n.item.users >= PORT_IN.minUsers)) continue;
    const n = like[0]?.like >= PORT_IN.near ? like[0].item : null;
    out.push({ id: x.id, slug: x.slug, name: x.name, summary: x.summary, users: x.users, rating: x.rating, ratings: x.ratings, updated: x.updated, way, near_id: n?.id ?? null, near: n?.name ?? null, near_users: n?.users ?? null });
  }
  return out.sort((a, b) => b.users - a.users);
}

// ---------------------------------------------------------------- D1

const lit = (v: unknown) => (v === null || v === undefined || v === "" ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replaceAll("'", "''")}'`);

/** One page of the Chrome extensions to compare with, by id. The + keeps to the order of the ids, so a page reads its own rows only. */
export const chromePageSql = (after: string, limit: number = PORT_IN.perPage) =>
  `SELECT id, name, users, site, substr(summary, 1, ${PORT_IN.summary}) AS summary FROM items WHERE id > '${after.replace(/[^a-p]/g, "")}' AND +users >= ${PORT_IN.chromeUsers} AND id NOT IN (SELECT id FROM items_gone) ORDER BY id LIMIT ${limit}`;

const COLS = ["id", "slug", "name", "summary", "users", "rating", "ratings", "updated", "way", "near_id", "near", "near_users"] as const;
export const PORT_INS_SCHEMA = `CREATE TABLE IF NOT EXISTS port_ins (day TEXT, id TEXT PRIMARY KEY, slug TEXT, name TEXT, summary TEXT, users INTEGER, rating REAL, ratings INTEGER,
  updated TEXT, way TEXT, near_id TEXT, near TEXT, near_users INTEGER);`;

/** SQL that puts a day's list in the place of the one before. */
export function portInsSql(day: string, rows: PortIn[]): string {
  const sql = [PORT_INS_SCHEMA, "DELETE FROM port_ins;"];
  for (let i = 0; i < rows.length; i += 50)
    sql.push(`INSERT INTO port_ins (day, ${COLS.join(", ")}) VALUES\n${rows.slice(i, i + 50).map((r) => `(${[day, ...COLS.map((c) => (c === "summary" ? r.summary.slice(0, PORT_IN.summary) : r[c]))].map(lit).join(",")})`).join(",\n")};`);
  return sql.join("\n");
}

export interface PortIns { day: string | null; rows: PortIn[] }
export async function readPortIns(db: Db): Promise<PortIns> {
  const { results } = await db.prepare(`SELECT day, ${COLS.join(", ")} FROM port_ins ORDER BY users DESC, id LIMIT ${PORT_IN.listMax}`).bind().all<PortIn & { day: string }>();
  return { day: results[0]?.day ?? null, rows: results.map(({ day: _, ...r }) => r) };
}
