/**
 * What the browser extension says about an extension beside its store page (/api/item/here): what that page leaves out. Its place, who else is
 * there, how crowded the words of its name are, the websites and permissions its manifest asks for, what else its publisher has, its Firefox
 * version, and how it moved. Taken from the page the site has of it (items.ts), and no more than the panel draws: nobody needs a login for it.
 */
import { itemPage, missingTable, type Db, type ItemHit, type ItemPage, type Keyword, type Publisher } from "./items";
import { hostIn } from "./sitehost";
import { stepOf, STEPS } from "./steps";
import { firefoxTwin } from "./twin";

/** How many of each the panel draws. */
export const BESIDE = { similar: 5, siblings: 3, words: 3, sites: 8, perms: 12, changes: 6 };

export type Peer = Pick<ItemHit, "id" | "name" | "users" | "rating" | "ratings" | "updated">;
/** How the users of its category (of the store, without one) lie: how many extensions have each step of users or more, up to the next step. */
export interface Field {
  /** by the steps of STEPS */
  n: number[];
  /** the step it is on itself, and how many others have exactly as many users */
  at: number;
  tied: number;
}
/** all: it can read every website. sites: the ones it names, n of them in all. */
export interface Access { all: boolean; sites: string[]; n: number; perms: string[] }
export interface Beside extends Pick<ItemPage, "history" | "latest" | "gone" | "week" | "month" | "rank" | "changes" | "ratings"> {
  item: Pick<ItemPage["item"], "id" | "name" | "created" | "read">;
  field: Field | null;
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

const within = (a: string, b: string) => ` ${a} `.includes(` ${b} `);
/**
 * The words of its name that others use too: runs before single words, the ones fewest share first, as "for youtube" says less than "dual
 * subtitles". One that is part of another, or has another in it, says the same again and is left out.
 */
export const wordsOf = (all: Keyword[]): Beside["words"] => all.filter((k) => k.names > 1)
  .sort((a, b) => Number(b.term.includes(" ")) - Number(a.term.includes(" ")) || a.names - b.names)
  .reduce<Keyword[]>((kept, k) => (kept.some((x) => within(x.term, k.term) || within(k.term, x.term)) ? kept : [...kept, k]), [])
  .slice(0, BESIDE.words).map(({ term, names, recent }) => ({ term, names, recent }));

/** counts: for each number of users there is, how many extensions have it (the table places, backfill.ts). */
export function fieldOf(counts: { users: number; n: number }[], users: number): Field {
  const n = STEPS.map(() => 0);
  for (const c of counts) n[stepOf(c.users)]! += c.n;
  return { n, at: stepOf(users), tied: Math.max(0, (counts.find((c) => c.users === users)?.n ?? 1) - 1) };
}
/** The counts are made once a day, by the same job as the places; before the first there is nothing to draw. */
async function field(db: Db, category: string | null, users: number): Promise<Field | null> {
  try {
    const { results } = await db.prepare("SELECT users, n FROM places WHERE category = ?1").bind(category ?? "").all<{ users: number; n: number }>();
    return results.length ? fieldOf(results, users) : null;
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}

export async function beside(db: Db, id: string): Promise<Beside | null> {
  const p = await itemPage(db, id);
  if (!p) return null;
  // the table of other stores is made by another job
  const [fox, lie] = await Promise.all([firefoxTwin(db, id).catch((e) => { if (missingTable(e)) return null; throw e; }), p.latest && field(db, p.item.category, p.latest.users)]);
  const { history, latest, gone, week, month, rank, ratings, details: d } = p, x = p.item;
  return {
    item: { id: x.id, name: x.name, created: x.created, read: x.read }, history, latest, gone, week, month, rank, ratings, field: lie, changes: p.changes.slice(0, BESIDE.changes),
    similar: p.similar.slice(0, BESIDE.similar).map(peer), words: wordsOf(p.keywords), access: d && accessOf(d.hosts, d.perms),
    publisher: p.publisher && { ...p.publisher, name: d?.pubName ?? null, others: p.siblings.slice(0, BESIDE.siblings).map(peer) },
    firefox: fox?.users ? { slug: fox.slug, users: fox.users } : null,
  };
}
