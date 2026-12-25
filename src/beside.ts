/**
 * What the browser extension says about an extension beside its store page (/api/item/here): what that page leaves out. Its place, who else is
 * there, how crowded the words of its name are, the websites and permissions its manifest asks for, what else its publisher has, its Firefox
 * version, and how it moved. Taken from the page the site has of it (items.ts), and no more than the panel draws: nobody needs a login for it.
 */
import { itemPage, missingTable, type Db, type ItemHit, type ItemPage, type Keyword, type Publisher } from "./items";
import { hostIn } from "./sitehost";
import { firefoxTwin } from "./twin";

/** How many of each the panel draws. */
export const BESIDE = { similar: 5, siblings: 3, words: 4, sites: 8, perms: 12, changes: 6 };

export type Peer = Pick<ItemHit, "id" | "name" | "users" | "rating" | "ratings" | "updated">;
/** all: it can read every website. sites: the ones it names, n of them in all. */
export interface Access { all: boolean; sites: string[]; n: number; perms: string[] }
export interface Beside extends Pick<ItemPage, "history" | "latest" | "gone" | "week" | "month" | "rank" | "changes" | "ratings"> {
  item: Pick<ItemPage["item"], "id" | "name" | "created" | "read">;
  similar: Peer[];
  words: Pick<Keyword, "term" | "names" | "recent">[];
  /** null: its manifest has not been read yet */
  access: Access | null;
  publisher: (Publisher & { name: string | null; others: Peer[] }) | null;
  /** its Firefox version, when there is one to be sure of */
  firefox: { slug: string; users: number } | null;
}

const peer = ({ id, name, users, rating, ratings, updated }: ItemHit): Peer => ({ id, name, users, rating, ratings, updated });
/** A pattern for every website, as in lib/perms.ts of the site; a file on the computer is no website. */
const EVERY = /^<all_urls>$|^(\*|https?):\/\/\*\//;

export function accessOf(hosts: string[], perms: string[]): Access {
  if ([...hosts, ...perms].some((h) => EVERY.test(h))) return { all: true, sites: [], n: 0, perms: named(perms) };
  const sites = [...new Set(hosts.map(hostIn).filter((h): h is string => !!h))];
  return { all: false, sites: sites.slice(0, BESIDE.sites), n: sites.length, perms: named(perms) };
}
const named = (perms: string[]) => perms.filter((p) => /^[\w.]+$/.test(p)).slice(0, BESIDE.perms);

/** The words of its name that others use too: runs before single words, the ones fewest share first, as "for youtube" says less than "dual subtitles". */
export const wordsOf = (all: Keyword[]): Beside["words"] => all.filter((k) => k.names > 1)
  .sort((a, b) => Number(b.term.includes(" ")) - Number(a.term.includes(" ")) || a.names - b.names).slice(0, BESIDE.words).map(({ term, names, recent }) => ({ term, names, recent }));

export async function beside(db: Db, id: string): Promise<Beside | null> {
  const p = await itemPage(db, id);
  if (!p) return null;
  // the table of other stores is made by another job
  const fox = await firefoxTwin(db, id).catch((e) => { if (missingTable(e)) return null; throw e; });
  const { history, latest, gone, week, month, rank, ratings, details: d } = p, x = p.item;
  return {
    item: { id: x.id, name: x.name, created: x.created, read: x.read }, history, latest, gone, week, month, rank, ratings, changes: p.changes.slice(0, BESIDE.changes),
    similar: p.similar.slice(0, BESIDE.similar).map(peer), words: wordsOf(p.keywords), access: d && accessOf(d.hosts, d.perms),
    publisher: p.publisher && { ...p.publisher, name: d?.pubName ?? null, others: p.siblings.slice(0, BESIDE.siblings).map(peer) },
    firefox: fox?.users ? { slug: fox.slug, users: fox.users } : null,
  };
}
