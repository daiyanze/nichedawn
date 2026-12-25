/**
 * Extensions with many users and far fewer ratings than others of their size: a line of figures on the pages of a term and of an extension.
 * It says nothing about why. Extensions that a company or a school installs for people have few ratings as a rule, and most of those found are
 * such ones, so nothing here may call a count wrong, and no call or score uses it.
 *
 * The build holds each extension next to the ones with half to twice its users, in its category and in the whole store, and writes the ones that
 * could ever count (data/index/few.json, which goes to nobody). Which of them do is up to the conditions an administrator sets (fewset.ts).
 */
import { FEW } from "./config";
import type { FewSet } from "./me";

/** Its users and ratings; then how many are of its size and their median of ratings, in its category (0, 0 without one) and in the whole store. */
export type FewRow = [users: number, ratings: number, n: number, median: number, allN: number, allMedian: number];
export type FewFile = Record<string, FewRow>;
/** An extension with few ratings, and what it is held against. store: the whole store, as its category has too few of its size. */
export interface Few { users: number; ratings: number; n: number; median: number; store: boolean }

interface Rated { id: string; users: number | null; nr: number | null; cat: string | null }

/** The part of a sorted list with half to twice as many users, and the middle of their ratings. */
function around(sorted: Rated[], users: number): [n: number, median: number] {
  // the first one with `at` users or more
  const from = (at: number) => { let a = 0, b = sorted.length; while (a < b) { const m = (a + b) >> 1; if (sorted[m].users! < at) a = m + 1; else b = m; } return a; };
  const r = sorted.slice(from(users / 2), from(users * 2 + 1)).map((x) => x.nr ?? 0).sort((x, y) => x - y), m = r.length >> 1;
  return [r.length, r.length ? (r.length % 2 ? r[m] : Math.round((r[m - 1] + r[m]) / 2)) : 0];
}

/** `items`: every extension in the store today. */
export function fewFile(items: Iterable<Rated>): FewFile {
  const all = [...items].filter((x) => (x.users ?? 0) >= FEW.floor.users / 2).sort((a, b) => a.users! - b.users!), cats = new Map<string, Rated[]>(), kept = new Map<string, [number, number]>(), out: FewFile = {};
  for (const x of all) if (x.cat) (cats.get(x.cat) ?? cats.set(x.cat, []).get(x.cat)!).push(x);
  const of = (cat: string | null, users: number): [number, number] => {
    const key = `${cat ?? ""} ${users}`, had = kept.get(key);
    if (had) return had;
    const v = around(cat ? cats.get(cat)! : all, users);
    kept.set(key, v);
    return v;
  };
  for (const x of all) {
    if (x.users! < FEW.floor.users) continue;
    const mine: [number, number] = x.cat ? of(x.cat, x.users!) : [0, 0], store = of(null, x.users!), ratings = x.nr ?? 0;
    if (under(ratings, Math.max(mine[1], store[1]), FEW.top.share)) out[x.id] = [x.users!, ratings, ...mine, ...store];
  }
  return out;
}

const under = (ratings: number, median: number, share: number) => median > 0 && ratings * 100 <= median * share;

/** What there is to say about an extension under these conditions; null: nothing. */
export function fewOf(file: FewFile | null, id: string, set: FewSet): Few | null {
  if (!set.on || !file || !Object.hasOwn(file, id)) return null;
  const [users, ratings, n, median, allN, allMedian] = file[id], store = n < set.others, f: Few = { users, ratings, store, n: store ? allN : n, median: store ? allMedian : median };
  return users >= set.users && f.n >= set.others && under(ratings, f.median, set.share) ? f : null;
}
/** The ones of a list that have few, by id; null when none has. */
export function fewIn(file: FewFile | null, ids: string[], set: FewSet): Record<string, Few> | null {
  const got = ids.flatMap((id) => { const f = fewOf(file, id, set); return f ? [[id, f] as const] : []; });
  return got.length ? Object.fromEntries(got) : null;
}
/** How many there are in the whole store. */
export const countFew = (file: FewFile, set: FewSet) => Object.keys(file).filter((id) => fewOf(file, id, { ...set, on: true })).length;

const n = (v: number) => v.toLocaleString("en-US");
const has = (f: Few) => (f.ratings ? `${n(f.ratings)} ${f.ratings === 1 ? "rating" : "ratings"}` : "No ratings");
/** The figures in full, for the extension's own page. */
export const fewSays = (f: Few) => `${has(f)} for ${n(f.users)} users. The ${n(f.n)} extensions in ${f.store ? "the store" : "its category"} with ${n(f.users / 2)} to ${n(f.users * 2)} users have a median of ${n(f.median)}.`;
/** The same for a row of a table that shows the users already. */
export const fewShort = (f: Few) => `${has(f)}, the median of ${n(f.n)} of its size ${f.store ? "in the store" : "in its category"} is ${n(f.median)}`;
/** Goes wherever the figures go. */
export const FEW_WHY = "Few ratings are common when a company or a school installs an extension for people, or when it comes with other software.";
