/**
 * The name check: who in the Chrome and Firefox stores already has a name, who comes close to it, and whether it carries
 * somebody else's brand. The names come from the scan's own lists, never from a store's search: Chrome's as files the build
 * writes (names/full-*.txt), Firefox's out of D1 (store_names), where one statement a day packs them into a few rows, so that a check
 * does not walk the 100,000 rows of store_items. What counts as close, and the brands, are set by an administrator (nameset.ts).
 * No requests here, so it can be tested.
 */
import { LISTING, LIST, NAMING } from "./config";
import type { Db } from "./items";
import type { NameAnswer, NameBrand, NameHit, NameSet } from "./me";

export class NamingError extends Error { constructor(public status: number, message: string) { super(message); } }

// ---------------------------------------------------------------- comparing two names

/** Words that join others: with or without them a name is the same. */
const JOIN = new Set("the a an and or for to of in on at by with your my".split(" "));
/** Scripts written without spaces: a letter of theirs counts for half a word. */
const DENSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const PART = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{M}\p{N}])+/gu;
const one = (w: string) => (w.length > 3 && !w.endsWith("ss") ? w.replace(/s$/, "") : w);
const weight = (w: string) => (DENSE.test(w) ? 0.5 : 1);
const total = (a: string[]) => a.reduce((s, w) => s + weight(w), 0);

/** A name taken apart once. joined: its letters without spaces and signs; head: those of the part before the first colon, bar or dash, where most names say what the product is called. */
export interface Named { words: string[]; joined: string; head: string }
const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/['’`™®©]/g, "");
const parts = (s: string): string[] => s.match(PART) ?? [];
export function take(name: string): Named {
  const s = plain(name.replace(/[™®©]/g, "")), all = parts(s), words = all.filter((w) => !JOIN.has(w)).map(one);
  return { words: words.length ? words : all, joined: all.join(""), head: parts(s.split(/\s[-–—~]+\s|[:|(\[–—]/).find((x) => parts(x).length) ?? "").join("") };
}

/** True when one letter was added, left out, changed or swapped with the next. */
export function oneOff(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
  return (x.length <= 1 && y.length <= 1) || (x.length === 2 && x[0] === y[1] && x[1] === y[0]);
}

/**
 * How far apart two names are: 0 the same, 0.5 one letter, else in words, up to `most`; null: further. One name may have all of the other
 * and more, or a word can be another one. Where words are missing or changed, more of them have to be shared than not.
 */
export function apart(mine: Named, theirs: Named, most: number): number | null {
  if (mine.joined === theirs.joined || (mine.head && mine.head === theirs.head)) return 0;
  if (mine.joined.length >= NAMING.letters && (oneOff(mine.joined, theirs.joined) || oneOff(mine.joined, theirs.head))) return 0.5;
  if (!most) return null;
  const left = [...theirs.words], missing = mine.words.filter((w) => { const i = left.indexOf(w); if (i < 0) return true; left.splice(i, 1); return false; });
  const gone = total(missing), shared = total(mine.words) - gone, off = Math.max(1, Math.ceil(Math.max(gone, total(left))));
  if (!shared || off > most || (gone && shared <= off)) return null;
  return off;
}

// ---------------------------------------------------------------- the lists

/** Chrome's names for the check and the search (search.ts), one a line, the biggest first: id, users, name. One the scan has not read has the name in its address. */
export const fullNames = (list: Iterable<{ id: string; users: number | null; name: string }>, shards: number = NAMING.shards): string[] => {
  const lines = [...list].sort((a, b) => (b.users ?? -1) - (a.users ?? -1)).map((x) => `${x.id}\t${x.users ?? ""}\t${x.name.replace(/\s+/g, " ").trim()}`), per = Math.ceil(lines.length / shards) || 1;
  return Array.from({ length: shards }, (_, k) => lines.slice(k * per, (k + 1) * per).join("\n"));
};

export const STORE_NAMES_SCHEMA = "CREATE TABLE IF NOT EXISTS store_names (store TEXT, part INTEGER, names TEXT, PRIMARY KEY (store, part));";
/** SQL that packs the names of the other stores in the same lines, with the address in place of the id. A part stays under the 100 KB one statement may have when a backup is read back. */
export const STORE_NAMES_SQL = `${STORE_NAMES_SCHEMA}
DELETE FROM store_names;
INSERT INTO store_names (store, part, names) SELECT store, part, group_concat(slug || char(9) || coalesce(users, '') || char(9) || replace(replace(replace(name, char(9), ' '), char(10), ' '), char(13), ' '), char(10))
  FROM (SELECT store, slug, users, name, (row_number() OVER (PARTITION BY store ORDER BY id) - 1) / ${NAMING.perPart} AS part FROM store_items) GROUP BY store, part;`;

type Found = NameHit & { off: number };
/** Collects who has the name or comes near it out of texts of lines, a text at a time: all of them at once would fill the memory of a Worker. */
export class Finder {
  private mine: Named;
  private hits: Found[] = [];
  private keys: string[];
  constructor(name: string, private set: Pick<NameSet, "words" | "users">, private out: ReadonlySet<string> = new Set()) {
    this.mine = take(name);
    // a near name has one of the words, whatever its case; a plural is found by its singular
    this.keys = [...new Set([...this.mine.words, this.mine.joined, this.mine.head])].filter(Boolean);
  }
  read(store: NameHit["store"], text: string): void {
    const { mine, keys, set } = this, start = mine.joined.slice(0, 2), long = mine.joined.length, typos = long >= NAMING.letters;
    for (const line of text.split("\n")) {
      const a = line.indexOf("\t"), b = line.indexOf("\t", a + 1);
      if (b < 0) continue;
      const name = line.slice(b + 1), low = name.toLowerCase();
      // taking a name apart costs far more than this look at it: it has one of the words, begins like the name (written in other pieces, or
      // with a slip in it), or is in letters that can be written in more than one way
      if (!keys.some((k) => low.includes(k)) && !low.startsWith(start) && !(typos && low.length >= long - 1 && (low[0] === start[0] || low[1] === start[1])) && !/[^\x00-\x7f]/.test(low)) continue;
      const id = line.slice(0, a);
      if (this.out.has(id)) continue;
      const off = apart(mine, take(name), set.words);
      if (off === null) continue;
      const users = b > a + 1 ? Number(line.slice(a + 1, b)) : null;
      this.hits.push({ store, id, name, users, how: off === 0 ? "same" : off < 1 ? "letter" : off === 1 ? "word" : "words", n: Math.max(1, Math.ceil(off)), off });
    }
  }
  /** The same names first, then the nearer and the bigger ones. A near one with fewer users than set is not worth a line. */
  found(): { same: number; near: number; most: number | null; rows: NameHit[] } {
    const same = this.hits.filter((h) => !h.off), near = this.hits.filter((h) => h.off && (h.users ?? 0) >= this.set.users);
    const rows = [...same, ...near].sort((a, b) => a.off - b.off || (b.users ?? -1) - (a.users ?? -1) || a.name.localeCompare(b.name));
    return { same: same.length, near: near.length, most: same.length ? Math.max(0, ...same.map((h) => h.users ?? 0)) : null, rows: rows.slice(0, LIST.rows).map(({ off: _, ...h }) => h) };
  }
}

// ---------------------------------------------------------------- brands

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
/** Words before a brand that say it is only what the extension works with. */
const WORKS = /(?:^|[^\p{L}])(?:for|with|to|on|in|from|into|para|pour|für|на|для)(?![\p{L}])|适用于|用于|支持|兼容|配合|適用於|對應/iu;

/** The brands in a name, each with whether it is written as what the extension works with, and if not, a way to write it. */
export function brandsIn(name: string, brands: string[]): NameBrand[] {
  const out: (NameBrand & { at: number })[] = [];
  let rest = name;
  // the longer first, so that "Google Docs" is not also Google
  for (const brand of [...brands].sort((a, b) => b.length - a.length)) {
    const latin = /^[\x20-\x7e]+$/.test(brand), inside = !latin || brand.length >= NAMING.inside;
    const m = new RegExp(inside ? esc(brand) : `(?<![a-z0-9])${esc(brand)}(?![a-z0-9])`, "i").exec(rest);
    if (!m) continue;
    rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
    const ok = WORKS.test(name.slice(0, m.index)), other = `${name.slice(0, m.index)} ${name.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").replace(/^[\s\-–—:|,.&+]+|[\s\-–—:|,&+]+$/g, "").trim();
    out.push({ brand, ok, better: ok || !parts(other).length ? null : `${other} for ${brand}`, at: m.index });
  }
  // with two of them in the way, a name with one moved is no better
  const wrong = out.filter((b) => !b.ok).length;
  return out.sort((a, b) => a.at - b.at).map(({ at: _, ...b }) => (wrong > 1 ? { ...b, better: null } : b));
}

// ---------------------------------------------------------------- the answer

/** Where the names come from. chrome: a text at a time, null when that one is not there. */
export interface NameLists { day: string; chrome: (() => Promise<string | null>)[]; db?: Db }

const all = async <T>(db: Db, sql: string, ...v: unknown[]): Promise<T[]> => { try { return (await db.prepare(sql).bind(...v).all<T>()).results; } catch (e) { if (/no such table/i.test(String((e as Error)?.message ?? e))) return []; throw e; } };

/** POST /api/name { name, id }: sent in the body, so that a name nobody knows yet is in no log of addresses. id: the extension that has the name already, left out. */
export async function checkName(b: Record<string, unknown>, lists: NameLists, set: NameSet): Promise<NameAnswer> {
  const name = typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim() : "", letters = [...name].length;
  if (letters > NAMING.most) throw new NamingError(400, "That is too long.");
  if (take(name).joined.length < 2) throw new NamingError(400, "Type a name of two letters at least.");
  if (!lists.chrome.length) throw new NamingError(503, "The scan has not listed the store yet.");
  const [packs, removed] = lists.db ? await Promise.all([all<{ names: string }>(lists.db, "SELECT names FROM store_names WHERE store = 'firefox' ORDER BY part"), all<{ id: string }>(lists.db, "SELECT id FROM removed")]) : [[], []];
  // the files are from the last build: one taken off the site since is still in them
  const find = new Finder(name, set, new Set([...removed.map((r) => r.id), ...(typeof b.id === "string" ? [b.id] : [])]));
  for (let i = 0; i < lists.chrome.length; i += NAMING.atOnce) {
    for (const text of await Promise.all(lists.chrome.slice(i, i + NAMING.atOnce).map((read) => read()))) {
      if (text === null) throw new NamingError(503, "The list of names could not be read. Try again in a minute.");
      find.read("chrome", text);
    }
  }
  for (const p of packs) find.read("firefox", p.names);
  return { name, letters, max: LISTING.nameMax, day: lists.day, firefox: packs.length > 0, ...find.found(), brands: brandsIn(name, set.brands), set: { words: set.words, users: set.users } };
}
