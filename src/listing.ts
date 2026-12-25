/**
 * The listing check: one extension's name, summary, languages and permissions beside the biggest extensions that use the same
 * term. For one that is in the store the comparing is done here. For a draft only the term comes in and the others go out: the page
 * compares, so that nothing of the draft is sent (draft.ts has the rules it is checked by). It says only what can be counted: how many
 * of the others do something. What the store ranks by is not public, so nothing here speaks of a place in its search, and the
 * store's search is never read: the others come from the scan's own database, by the words of their names and summaries.
 */
import { toks } from "./check";
import { LISTING } from "./config";
import { idIn, missingTable, type Db, type ItemRow } from "./items";
import type { ListingPage, ListPeer, ListPeers, ListSet } from "./me";
import { comparison, uses, type Side } from "./notes";
import { isRemoved } from "./removed";
import type { StorePage } from "./storepage";

export class ListingError extends Error { constructor(public status: number, message: string) { super(message); } }

const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** A term as typed, and its words: Latin ones as the scan cuts them, any other script as it is written. */
export function cleanWords(raw: unknown): { term: string; words: string[] } {
  const term = text(raw).toLowerCase(), words = term.split(" ").flatMap((w) => (/^[\x21-\x7e]+$/.test(w) ? toks(w) : [w])).filter(Boolean);
  if ([...words.join("")].length < 2) throw new ListingError(400, "Type the term people would search for, two letters at least.");
  if (words.length > LISTING.words || term.length > LISTING.term) throw new ListingError(400, `Use at most ${LISTING.words} words for the term.`);
  return { term, words };
}

type Found = ItemRow & { d_read: string | null; langs: number | null; mv: number | null; perms: string | null; hosts: string | null; privacy: string | null };
const COLS = "i.id, i.name, i.summary, i.users, i.rating, i.ratings, i.updated, i.publisher, i.read, d.read AS d_read, d.langs, d.mv, d.perms, d.hosts, d.privacy";
const list = (v: string | null): string[] => { try { const a = JSON.parse(v ?? "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string") : []; } catch { return []; } };
const sideOf = (r: Found): Side => ({ name: r.name, summary: r.summary, rating: r.rating, ratings: r.ratings, updated: r.updated, langs: r.langs, mv: r.mv,
  perms: r.d_read ? list(r.perms) : null, hosts: r.d_read ? list(r.hosts) : null, privacy: r.d_read ? !!r.privacy : null });

/** The biggest extensions with every word of the term in their name or summary, walked from the biggest down. */
async function biggest(db: Db, words: string[], self: { id: string | null; publisher: string | null }, most: number): Promise<Found[]> {
  const where = words.map((_, i) => `instr(lower(i.name || ' ' || coalesce(i.summary, '')), ?${i + 1}) > 0`).join(" AND ");
  const rows = await all<Found>(db, `SELECT ${COLS} FROM items i LEFT JOIN details d ON d.id = i.id WHERE i.users IS NOT NULL AND ${where}
    AND NOT EXISTS (SELECT 1 FROM items_gone g WHERE g.id = i.id AND g.day >= i.read) ORDER BY i.users DESC LIMIT ${LISTING.found}`, ...words);
  // "tab" is not in "table"; and somebody's own other extensions are not who they are up against
  return rows.filter((r) => r.id !== self.id && !(self.publisher && r.publisher === self.publisher) && uses(`${r.name} ${r.summary ?? ""}`, words)).slice(0, most);
}

const peer = (r: Found): ListPeer => ({ id: r.id, ...sideOf(r), users: r.users! });

/** POST /api/listing { term, item } for one in the store, or { term } for the others a draft is compared with. */
export async function checkListing(db: Db | undefined, b: Record<string, unknown>, page: StorePage, set: ListSet, now = Date.now()): Promise<ListingPage | ListPeers> {
  if (!db) throw new ListingError(503, "The extension database is not connected.");
  const { term, words } = cleanWords(b.term), today = new Date(now).toISOString().slice(0, 10);
  try {
    if (b.item === undefined) return { term, words, others: (await biggest(db, words, { id: null, publisher: null }, set.others)).map(peer) };
    const id = idIn(text(b.item));
    if (!id) throw new ListingError(400, "That is not the address of an extension in the Chrome Web Store.");
    if (await isRemoved(db, id)) throw new ListingError(404, "Its publisher had it taken off this site.");
    const [[kept], live] = await Promise.all([all<Found>(db, `SELECT ${COLS} FROM items i LEFT JOIN details d ON d.id = i.id WHERE i.id = ?`, id), page(id)]);
    let me: Side, publisher: string | null, read: string;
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
    const [others, [same]] = await Promise.all([biggest(db, words, { id, publisher }, set.others), all<{ n: number }>(db, "SELECT count(*) AS n FROM items WHERE lower(name) = ?1 AND id <> ?2 AND NOT EXISTS (SELECT 1 FROM items_gone g WHERE g.id = items.id AND g.day >= items.read)", me.name.toLowerCase(), id)]);
    return comparison(me, others.map(peer), { term, words, id, read, twins: same.n }, set, now);
  } catch (e) {
    if (missingTable(e)) throw new ListingError(503, "The scan has not filled the database yet.");
    throw e;
  }
}
