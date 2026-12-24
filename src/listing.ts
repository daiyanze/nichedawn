/**
 * The listing check: one extension's name, summary, languages and permissions beside the biggest extensions that use the same
 * term. It takes one that is in the store, or a draft typed in before the launch. It says only what can be counted: how many
 * of the others do something. What the store ranks by is not public, so nothing here speaks of a place in its search, and the
 * store's search is never read: the others come from the scan's own database, by the words of their names and summaries.
 */
import { permRows, siteAccess } from "../web/lib/perms";
import { hasWord, toks } from "./check";
import { LISTING } from "./config";
import { manifest } from "./cws";
import { idIn, missingTable, type Db, type ItemRow } from "./items";
import type { ListingNote, ListingPage } from "./me";
import { isRemoved } from "./removed";
import type { StorePage } from "./storepage";

export class ListingError extends Error { constructor(public status: number, message: string) { super(message); } }

const DAY = 86400_000;
const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** A term as typed, and its words: Latin ones as the scan cuts them, any other script as it is written. */
export function cleanWords(raw: unknown): { term: string; words: string[] } {
  const term = text(raw).toLowerCase(), words = term.split(" ").flatMap((w) => (/^[\x21-\x7e]+$/.test(w) ? toks(w) : [w])).filter(Boolean);
  if ([...words.join("")].length < 2) throw new ListingError(400, "Type the term people would search for, two letters at least.");
  if (words.length > LISTING.words || term.length > LISTING.term) throw new ListingError(400, `Use at most ${LISTING.words} words for the term.`);
  return { term, words };
}

/** True when every word of the term is in the text. */
export function uses(s: string | null, words: string[]): boolean {
  const set = new Set(toks(s)), low = (s ?? "").toLowerCase();
  return words.every((w) => (/^[a-z0-9.]+$/.test(w) ? hasWord(set, w) : low.includes(w)));
}

/** One extension as the check sees it. null: not known. */
export interface Side {
  name: string;
  summary: string | null;
  langs: number | null;
  perms: string[] | null;
  hosts: string[] | null;
  mv: number | null;
  /** has a privacy policy */
  privacy: boolean | null;
  rating: number | null;
  ratings: number | null;
  updated: string | null;
}

/** Permissions as typed: a whole manifest.json, or their names with anything between them. */
export function readPerms(raw: string): { perms: string[]; hosts: string[]; mv: number | null } | null {
  if (!raw.trim()) return null;
  if (raw.trim().startsWith("{")) {
    const m = manifest(raw);
    if (!m) throw new ListingError(400, "That manifest.json cannot be read. Paste the whole file.");
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    const scripts = Array.isArray(m.content_scripts) ? m.content_scripts.flatMap((c) => list((c as { matches?: unknown } | null)?.matches)) : [];
    return { ...split([...list(m.permissions), ...list(m.host_permissions), ...scripts]), mv: m.manifest_version === 2 || m.manifest_version === 3 ? m.manifest_version : null };
  }
  return { ...split(raw.split(/[\s,;"'[\]]+/).filter(Boolean)), mv: null };
}
const isHost = (p: string) => p === "<all_urls>" || p.includes("://");
const split = (a: string[]) => ({ perms: [...new Set(a.filter((p) => !isHost(p)))], hosts: [...new Set(a.filter(isHost))] });

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const known = <T, U>(a: T[], of: (x: T) => U | null) => a.map(of).filter((v): v is U => v !== null);

/**
 * What stands out, the things to change first. A part is compared only when LISTING.enough of the others are known in it.
 * fix: the store or Chrome does not take it, or it is missing. look: most of the others do it another way. ok: like most of them, or better.
 */
export function notesOf(me: Side, them: Side[], words: string[], twins: number, now: number): ListingNote[] {
  const out: ListingNote[] = [], enough = (n: number) => n >= LISTING.enough;
  const add = (id: ListingNote["id"], state: ListingNote["state"], more: Omit<ListingNote, "id" | "state"> = {}) => out.push({ id, state, ...more });
  const letters = (s: string | null) => [...(s ?? "")].length;

  if (letters(me.name) > LISTING.nameMax) add("nameLong", "fix", { mine: letters(me.name), theirs: LISTING.nameMax });
  if (!me.summary) add("noSummary", "fix");
  else if (letters(me.summary) > LISTING.summaryMax) add("summaryLong", "fix", { mine: letters(me.summary), theirs: LISTING.summaryMax });
  if (me.mv === 2) add("manifest", "fix");
  if (twins) add("twins", "look", { n: twins });

  if (enough(them.length)) {
    const many = (n: number) => n * 2 >= them.length;
    const n = them.filter((x) => uses(x.name, words)).length, inName = uses(me.name, words);
    add("name", inName || !many(n) ? "ok" : "look", { yes: inName, n, of: them.length });
    if (me.summary) {
      const s = them.filter((x) => uses(x.summary, words)).length, yes = uses(me.summary, words);
      add("summary", yes || !many(s) ? "ok" : "look", { yes, n: s, of: them.length });
      const theirs = median(them.map((x) => letters(x.summary)));
      if (letters(me.summary) * 2 < theirs) add("summaryShort", "look", { mine: letters(me.summary), theirs });
    }
  }
  const langs = known(them, (x) => x.langs);
  if (me.langs !== null && enough(langs.length)) add("languages", me.langs >= median(langs) ? "ok" : "look", { mine: me.langs, theirs: median(langs), of: langs.length });

  const asks = them.filter((x) => x.perms !== null), every = (x: Side) => siteAccess(x.hosts ?? []).all;
  if (me.perms !== null && enough(asks.length)) {
    const n = asks.filter(every).length, yes = every(me);
    add("sites", yes && n * 2 < asks.length ? "look" : "ok", { yes, n, of: asks.length });
    const rare = permRows(me.perms).filter((p) => p.wide).map((p) => ({ name: p.name, n: asks.filter((x) => x.perms!.includes(p.name)).length })).filter((p) => p.n * 4 < asks.length);
    add("permissions", rare.length ? "look" : "ok", { list: rare, of: asks.length });
  }
  const policy = known(them, (x) => x.privacy);
  if (me.privacy !== null && enough(policy.length)) { const n = policy.filter(Boolean).length; add("privacy", me.privacy || n * 2 < policy.length ? "ok" : "look", { yes: me.privacy, n, of: policy.length }); }
  const rated = known(them, (x) => (x.rating && (x.ratings ?? 0) >= LISTING.ratings ? x.rating : null));
  if (me.rating && (me.ratings ?? 0) >= LISTING.ratings && enough(rated.length)) add("rating", me.rating >= median(rated) ? "ok" : "look", { mine: me.rating, theirs: median(rated), of: rated.length });
  const since = (d: string) => Math.max(0, Math.floor((now - Date.parse(d)) / DAY)), ages = known(them, (x) => (x.updated ? since(x.updated) : null));
  if (me.updated && enough(ages.length)) add("updated", since(me.updated) > LISTING.staleDays && since(me.updated) > median(ages) ? "look" : "ok", { mine: since(me.updated), theirs: median(ages), of: ages.length });
  const order = { fix: 0, look: 1, ok: 2 };
  return out.sort((a, b) => order[a.state] - order[b.state]);
}

type Found = ItemRow & { d_read: string | null; langs: number | null; mv: number | null; perms: string | null; hosts: string | null; privacy: string | null };
const COLS = "i.id, i.name, i.summary, i.users, i.rating, i.ratings, i.updated, i.publisher, i.read, d.read AS d_read, d.langs, d.mv, d.perms, d.hosts, d.privacy";
const list = (v: string | null): string[] => { try { const a = JSON.parse(v ?? "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string") : []; } catch { return []; } };
const sideOf = (r: Found): Side => ({ name: r.name, summary: r.summary, rating: r.rating, ratings: r.ratings, updated: r.updated, langs: r.langs, mv: r.mv,
  perms: r.d_read ? list(r.perms) : null, hosts: r.d_read ? list(r.hosts) : null, privacy: r.d_read ? !!r.privacy : null });

/** The biggest extensions with every word of the term in their name or summary, walked from the biggest down. */
async function biggest(db: Db, words: string[], self: { id: string | null; publisher: string | null }): Promise<Found[]> {
  const where = words.map((_, i) => `instr(lower(i.name || ' ' || coalesce(i.summary, '')), ?${i + 1}) > 0`).join(" AND ");
  const rows = await all<Found>(db, `SELECT ${COLS} FROM items i LEFT JOIN details d ON d.id = i.id WHERE i.users IS NOT NULL AND ${where}
    AND NOT EXISTS (SELECT 1 FROM items_gone g WHERE g.id = i.id AND g.day >= i.read) ORDER BY i.users DESC LIMIT ${LISTING.found}`, ...words);
  // "tab" is not in "table"; and somebody's own other extensions are not who they are up against
  return rows.filter((r) => r.id !== self.id && !(self.publisher && r.publisher === self.publisher) && uses(`${r.name} ${r.summary ?? ""}`, words)).slice(0, LISTING.others);
}

/** POST /api/listing { term, item } or { term, name, summary, langs, perms }: sent in the body, so that a name nobody knows yet is in no log of addresses. */
export async function checkListing(db: Db | undefined, b: Record<string, unknown>, page: StorePage, now = Date.now()): Promise<ListingPage> {
  if (!db) throw new ListingError(503, "The extension database is not connected.");
  const { term, words } = cleanWords(b.term), today = new Date(now).toISOString().slice(0, 10);
  let me: Side, id: string | null = null, publisher: string | null = null, read: string | null = null;
  try {
    if (b.item !== undefined) {
      id = idIn(text(b.item));
      if (!id) throw new ListingError(400, "That is not the address of an extension in the Chrome Web Store.");
      if (await isRemoved(db, id)) throw new ListingError(404, "Its publisher had it taken off this site.");
      const [[kept], live] = await Promise.all([all<Found>(db, `SELECT ${COLS} FROM items i LEFT JOIN details d ON d.id = i.id WHERE i.id = ?`, id), page(id)]);
      if (live && live !== "busy") {
        const m = live.more;
        me = { name: live.name ?? "", summary: live.desc ?? null, rating: live.rating, ratings: live.nr, updated: live.updated ? new Date(live.updated * 1000).toISOString().slice(0, 10) : null,
          langs: m?.langs ?? null, mv: m?.mv ?? null, perms: m?.perms ?? null, hosts: m?.hosts ?? null, privacy: m ? !!m.privacy : null };
        publisher = live.pub?.id ?? kept?.publisher ?? null;
        read = today;
      } else if (kept) {
        me = sideOf(kept);
        publisher = kept.publisher;
        read = kept.read;
      } else throw live ? new ListingError(503, "The scan has not read it yet, and the store does not answer at the moment. Try again in half an hour.") : new ListingError(404, "The store has no such extension.");
    } else {
      const name = text(b.name), summary = text(b.summary), perms = typeof b.perms === "string" ? b.perms : "", langs = b.langs === "" || b.langs === undefined ? null : Number(b.langs);
      if (!name) throw new ListingError(400, "Give the extension a name.");
      if (name.length > 300 || summary.length > 1000 || perms.length > 50_000) throw new ListingError(400, "That is too long.");
      if (langs !== null && !(Number.isInteger(langs) && langs >= 1 && langs <= 200)) throw new ListingError(400, "Give the number of languages as a whole number.");
      const p = readPerms(perms);
      me = { name, summary: summary || null, langs, perms: p?.perms ?? null, hosts: p?.hosts ?? null, mv: p?.mv ?? null, privacy: null, rating: null, ratings: null, updated: null };
    }
    const [others, [same]] = await Promise.all([biggest(db, words, { id, publisher }), all<{ n: number }>(db, "SELECT count(*) AS n FROM items WHERE lower(name) = ?1 AND id <> ?2 AND NOT EXISTS (SELECT 1 FROM items_gone g WHERE g.id = items.id AND g.day >= items.read)", me.name.toLowerCase(), id ?? "")]);
    return {
      term, id, name: me.name, summary: me.summary, read, known: others.filter((r) => r.d_read).length, notes: notesOf(me, others.map(sideOf), words, same.n, now),
      others: others.map((r) => ({ id: r.id, name: r.name, summary: r.summary, users: r.users!, inName: uses(r.name, words), inSummary: uses(r.summary, words), langs: r.langs })),
    };
  } catch (e) {
    if (missingTable(e)) throw new ListingError(503, "The scan has not filled the database yet.");
    throw e;
  }
}
