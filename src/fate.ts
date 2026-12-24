/**
 * How the extensions that already carry a term did: how many there are, how many users they have today, how many left
 * the store, and of those out for a year or more how many still have next to no users. The call on a term says whether
 * new extensions are growing now; this says what became of everybody who tried.
 *
 * The build counts it for every term a scan has checked (fates.ts, data/index/fates.json); the instant check
 * counts it from the name list (live.ts). Both count names only: every word of the term, in any order, plurals too.
 * Extensions the scan has never read are left out, as nothing is known about them.
 */
import { FATE } from "./config";

/** What is counted of an extension. No user count: the store shows none for the smallest, so it counts as 0. */
export interface Tried { users: number | null; created: number | null; gone?: boolean }

export interface Fate {
  /** listed today, by users: under FATE.few, under FATE.some, and the rest */
  few: number;
  some: number;
  many: number;
  /** no longer in the store (known since FATE.from) */
  gone: number;
  /** of the listed ones, out for FATE.days or more, and how many of those have fewer than FATE.few users */
  old: number;
  oldFew: number;
}
/** The same two figures for the whole store, to hold a term's against. */
export type StoreFate = Pick<Fate, "old" | "oldFew">;

export function fateOf(all: Iterable<Tried>, now: number): Fate {
  const f: Fate = { few: 0, some: 0, many: 0, gone: 0, old: 0, oldFew: 0 };
  for (const x of all) {
    if (x.gone) { f.gone++; continue; }
    const users = x.users ?? 0, few = users < FATE.few;
    if (few) f.few++; else if (users < FATE.some) f.some++; else f.many++;
    if (x.created && now - x.created >= FATE.days * 86400) { f.old++; if (few) f.oldFew++; }
  }
  return f;
}

export const triedOf = (f: Fate) => f.few + f.some + f.many + f.gone;

/** data/index/fates.json */
export interface Fates { store: StoreFate; terms: Record<string, Fate> }

const n = (v: number) => v.toLocaleString("en-US");
export const percent = (k: number, of: number) => (of ? Math.round((100 * k) / of) : 0);

/**
 * What the figures say, in a sentence or two. Nothing is concluded from fewer than FATE.enough extensions, or from ones
 * that had less than a year: most of the store stays under 100 users, so a term is only better or worse than that
 * when the difference is more than chance would make with this many.
 */
export function fateSays(f: Fate, store?: StoreFate | null): string[] {
  const all = triedOf(f);
  if (!all) return ["No extension has this term in its name yet"];
  if (all < FATE.enough) return [`Only ${n(all)} ${all === 1 ? "extension has" : "extensions have"} tried this term, too few to tell`];
  if (f.old < FATE.enough) return [`${n(all)} extensions have tried this term, but ${f.old ? `only ${n(f.old)} of them ${f.old === 1 ? "has" : "have"}` : "none has"} been out for a year, so it is too early to tell`];
  const out = [`${n(f.old)} extensions with this term have been out for a year or more, and ${n(f.oldFew)} of them (${percent(f.oldFew, f.old)}%) still have fewer than ${FATE.few} users.`];
  if (store?.old) {
    const usual = store.oldFew / store.old, off = f.oldFew / f.old - usual, chance = 1.64 * Math.sqrt((usual * (1 - usual)) / f.old), pct = percent(store.oldFew, store.old);
    out.push(off > chance ? `That is worse than the whole store, where it is ${pct}%.` : off < -chance ? `That is better than the whole store, where it is ${pct}%.` : `That is about the same as the whole store, where it is ${pct}%.`);
  }
  return out;
}
