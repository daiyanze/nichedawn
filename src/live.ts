/**
 * The instant check: judge any term now, with the rules of the daily scan (judge.ts).
 *
 * The extensions of a term are the ones with every word of it in their name, found in the name list
 * the build wrote (names.ts). Numbers come from the catalog when the scan's reading is recent enough
 * (CHECK.freshDays for a young extension, CHECK.staleDays otherwise), and from the extension's store page
 * otherwise: at most CHECK.maxLive pages per check, read as USER_AGENT, stopping at the first sign that the
 * store is throttling (StoreBusy). Nothing here needs the Worker runtime, so it is tested with plain functions.
 */
import { CHECK, SCAN } from "./config";
import { makeBrief, type Brief } from "./brief";
import { hasAllIn, stat, toks } from "./check";
import { staleLeader } from "./gaps";
import type { Few } from "./few";
import { fateOf, type Fate, type StoreFate, type Tried } from "./fate";
import { judge } from "./judge";
import type { NameRow } from "./names";
import type { Gap, Item, Verdict } from "./types";

/** Thrown by `detail` when the store answers 429/503 or a page with no data (a block or captcha page). */
export class StoreBusy extends Error {}

export interface CheckDeps {
  /** the name list and the day it was written */
  names(): Promise<{ day: string; rows: NameRow[]; gone?: NameRow[]; store?: StoreFate | null }>;
  /** read one extension's store page; null when it cannot be read, StoreBusy when the store is throttling. Leave out to use catalog numbers only. */
  detail?: (id: string) => Promise<Item | null>;
  /** the day's pages are read: no page is read, and the answer says so if it wanted any */
  spent?: boolean;
  now: number;
}

export interface CheckResult {
  term: string;
  /** day of the name list */
  day: string;
  verdict: Verdict;
  /** extensions with the term in their name, in the whole store */
  matched: number;
  /** how many of them the verdict counts (at most SCAN.matchCap) */
  counted: number;
  /** pages read just now, and how many of those failed */
  read: number;
  failed: number;
  /** true when not every matching extension could be counted: treat the verdict as a first look */
  partial: boolean;
  /** true when the store throttled the reads (or had shortly before): numbers are the scan's readings */
  busy: boolean;
  /** true when pages were wanted but the day's reads for everybody are used up: numbers are the scan's readings */
  capped?: true;
  gap: Gap | null;
  /** how the extensions with the term did, and the whole store to compare with */
  fate?: Fate;
  store?: StoreFate | null;
  /** which of the brief's extensions have few ratings for their users (few.ts); the Worker adds it to each answer */
  few?: Record<string, Few> | null;
  brief: Brief;
  rows: { id: string; name: string; users: number; age: number | null; updated_days: number | null }[];
}

export class CheckError extends Error {}

/** The term as the check uses it: lower-case words. Throws CheckError when it cannot be checked. */
export function cleanTerm(raw: string): string {
  const words = toks(raw);
  const term = words.join(" ");
  if (term.length < 2) throw new CheckError("Type at least two letters or digits.");
  if (words.length > CHECK.maxWords || term.length > CHECK.maxChars) throw new CheckError(`Use at most ${CHECK.maxWords} words and ${CHECK.maxChars} characters.`);
  return term;
}

async function pool<T, R>(xs: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, xs.length) }, async () => {
    while (next < xs.length) {
      const i = next++;
      out[i] = await fn(xs[i]);
    }
  }));
  return out;
}

const DAY = 86400;
/** Is the scan's reading of an extension recent enough to judge with, on the name list's day? */
export function fresh(x: Item & { read: string }, day: string, now: number): boolean {
  const age = (Date.parse(day) - Date.parse(x.read)) / (DAY * 1000);
  if (!(age >= 0)) return age < 0; // read after the list was written; an unparsable date is not fresh
  const young = x.created !== null && x.created !== undefined && now - x.created < CHECK.youngDays * DAY;
  return age <= (young ? CHECK.freshDays : CHECK.staleDays);
}

export async function checkTerm(raw: string, deps: CheckDeps): Promise<CheckResult> {
  const term = cleanTerm(raw);
  const qt = term.split(" ");
  const { day, rows, gone = [], store = null } = await deps.names();
  const hits = rows.filter((r) => hasAllIn(r.words, qt));
  const tried: Tried[] = [...rows.flatMap((r) => (r.tried && hasAllIn(r.more ? `${r.words} ${r.more}` : r.words, qt) ? r.tried : [])), ...gone.filter((r) => hasAllIn(r.words, qt)).flatMap((r) => (r.tried ? { ...r.tried, gone: true } : []))];
  // newest known first, then the ones nobody has read yet
  const born = (r: NameRow) => r.item?.created ?? 0;
  const picked = [...hits].sort((a, b) => born(b) - born(a)).slice(0, SCAN.matchCap);

  const items: Record<string, Item> = {};
  const want: NameRow[] = [];
  for (const r of picked) {
    if (r.item && (!deps.detail || fresh(r.item, day, deps.now))) items[r.id] = r.item;
    else if (deps.detail) want.push(r);
    else if (r.item) items[r.id] = r.item;
  }
  // never read first, then the oldest readings; the rest keep the reading they have
  want.sort((a, b) => (a.item ? 1 : 0) - (b.item ? 1 : 0) || (a.item?.read ?? "").localeCompare(b.item?.read ?? ""));
  const most = deps.spent ? 0 : CHECK.maxLive, todo = want.slice(0, most);
  for (const r of want.slice(most)) if (r.item) items[r.id] = r.item;
  let failed = 0, read = 0, busy = false;
  await pool(todo, CHECK.connections, async (r) => {
    let x: Item | null = null;
    if (!busy) {
      read++;
      x = await deps.detail!(r.id).catch((e) => {
        if (e instanceof StoreBusy) busy = true;
        return null;
      });
    }
    if (x) items[r.id] = x;
    else if (r.item) items[r.id] = r.item; // an older reading is better than none
    else failed++;
  });

  const s = stat(term, Object.values(items), deps.now);
  const counted = Object.keys(items).length;
  const verdict = judge(s);
  return {
    term, day, verdict, brief: makeBrief(s, items, verdict, deps.now), matched: hits.length, counted, read, failed,
    partial: counted < hits.length, busy, ...(deps.spent && want.length > 0 && { capped: true as const }),
    gap: staleLeader(s, items, deps.now), fate: fateOf(tried, deps.now), store,
    rows: s.rows.filter((r) => r.rel).sort((a, b) => b.users - a.users).slice(0, CHECK.rows).map((r) => {
      const u = items[r.id!]?.updated;
      return { id: r.id!, name: r.name, users: r.users, age: r.age, updated_days: u ? Math.trunc((deps.now - u) / 86400) : null };
    }),
  };
}
