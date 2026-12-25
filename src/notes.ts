/**
 * What stands out in one extension beside others of the same term: pure counting, shared by the Worker (listing.ts, for one in the
 * store) and the page (a draft, which never leaves the browser). No DOM and no database in this file.
 */
import { permRows, siteAccess } from "../web/lib/perms";
import { hasWord, toks } from "./check";
import { LISTING } from "./config";
import type { ListingNote, ListingPage, ListPeer, ListSet } from "./me";

const DAY = 86400_000;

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

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const known = <T, U>(a: T[], of: (x: T) => U | null) => a.map(of).filter((v): v is U => v !== null);

/**
 * What stands out, the things to change first. A part is compared only when set.enough of the others are known in it.
 * fix: the store or Chrome does not take it, or it is missing. look: most of the others do it another way. ok: like most of them, or better.
 */
export function notesOf(me: Side, them: Side[], words: string[], twins: number, set: Pick<ListSet, "enough" | "every" | "few">, now: number): ListingNote[] {
  const out: ListingNote[] = [], enough = (n: number) => n >= set.enough;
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
    add("sites", yes && n * 100 < set.every * asks.length ? "look" : "ok", { yes, n, of: asks.length });
    const rare = permRows(me.perms).filter((p) => p.wide).map((p) => ({ name: p.name, n: asks.filter((x) => x.perms!.includes(p.name)).length })).filter((p) => p.n * 100 < set.few * asks.length);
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

/** The whole answer. read: the day of what is said about the extension itself, null for a draft. */
export function comparison(me: Side, others: ListPeer[], at: { term: string; words: string[]; id: string | null; read: string | null; twins: number }, set: ListSet, now: number): ListingPage {
  const { term, words, id, read, twins } = at;
  return {
    term, id, name: me.name, summary: me.summary, read, known: others.filter((r) => r.perms !== null).length, enough: set.enough, notes: notesOf(me, others, words, twins, set, now),
    others: others.map((r) => ({ id: r.id, name: r.name, summary: r.summary, users: r.users, inName: uses(r.name, words), inSummary: uses(r.summary, words), langs: r.langs })),
  };
}
