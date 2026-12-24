/**
 * The figures of the yearly report (/report/2026, drawn by yearpage.ts): counts over the extensions that are in the store on the day
 * of the count, by the day they were created. `bun run year` (scripts/year.ts) counts them and writes docs/report/<year>.json.
 *
 * What the data cannot say, the report must not either. The daily scan began in December 2026, so there is no list of what the store
 * held before: an extension that was launched and removed earlier in the year is not in here, and no user count is older than that.
 * Totals only: no extension and no publisher is named.
 */
import { toks } from "./check";
import type { Item } from "./types";

/** Names or one-line descriptions with one of these are about AI. English words, as the store shows them to an English reader. */
export const AI = /(?<![a-z0-9])(?:ai|gpt|chat ?gpt|claude|gemini|copilot|llms?|openai|anthropic|grok|deepseek|notebook ?lm|perplexity|codex|mcp)(?![a-z0-9])/;
const PRODUCTS: [string, RegExp][] = [["ChatGPT", /\bchat ?gpt\b/], ["Claude", /\bclaude\b/], ["Gemini", /\bgemini\b/], ["Copilot", /\bcopilot\b/], ["Grok", /\bgrok\b/], ["NotebookLM", /\bnotebook ?lm\b/], ["DeepSeek", /\bdeepseek\b/]];
/** Subjects that were almost absent before the year, picked by hand from the phrases that were new in it. */
const SUBJECTS: [string, RegExp][] = [["web table", /\bweb tables?\b/], ["ai visibility", /\bai visibility\b/], ["browser bridge", /\bbrowser bridge\b/], ["ai usage", /\bai usage\b/], ["browser control", /\bbrowser control\b/], ["webmcp", /\bwebmcp\b/], ["claude code", /\bclaude code\b/]];
/** Words that say nothing about what an extension does. */
const PLAIN = new Set("the and for with your you any all new from this that not one more get our out use are can its how who per via chrome extension browser google web full free pro plus lite easy simple quick smart auto para con los las del der die das und mit für les des pour".split(" "));

export const SIZES = [1000, 10_000, 100_000, 1_000_000];
/** From how many launches in one month a publisher counts as launching many. */
export const MANY = 3;
/** A word is listed when this many publishers used it: in the year for one that grew, in the year before for one that faded. */
export const WORD = { grew: 500, faded: 200, rows: 12, fadedRows: 8 };

export interface Launch { month: string; launches: number; publishers: number; /** launches by publishers with MANY or more that month, of `known` whose publisher is known */ many: number; known: number; /** launches about AI, of `told` whose description was read */ ai: number; told: number }
export interface Word { word: string; before: number; now: number }
export interface Year {
  year: number;
  /** the scan the figures are from, and the last day something in them was created */
  day: string;
  last: string;
  /** extensions in the store, and those created in the year and in the year before */
  listed: number;
  /** items without a category, which are left out of everything else */
  bare: number;
  launched: number;
  before: number;
  /** publishers with a launch in the year; those with exactly one; those with nothing older in the store */
  publishers: number;
  single: number;
  fresh: number;
  /** both years, month by month */
  months: Launch[];
  products: Word[];
  subjects: Word[];
  grew: Word[];
  faded: Word[];
  /** launches of each quarter: the median of their users, and how many reached 100, 1,000 and 10,000 */
  quarters: { q: number; n: number; median: number; k: [number, number, number] }[];
  /** launches of the year that reached each of SIZES */
  reached: number[];
  /** by size (from SIZES[i] to the next): extensions from before the year, without an update in it, and without one in the year before either */
  stale: { from: number; n: number; one: number; two: number }[];
  /** what the store shows as users of the ones with 10,000 or more and no update in the year, added up */
  staleUsers: number;
}

const dayOf = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);

/** Counts the year. `items` are the extensions in the store (themes are left out here), `about` the words of their descriptions. */
export function countYear(year: number, day: string, items: Iterable<Item>, about: Map<string, string>): Year {
  const Y = String(year), P = String(year - 1);
  // a theme's category is one word, an extension's has a part before a slash
  const store = [...items], all = store.filter((x) => x.cat?.includes("/")).map((x) => {
    const words = toks(x.name);
    return { users: x.users ?? 0, made: x.created ? dayOf(x.created) : "", updated: x.updated ? dayOf(x.updated) : "", pub: x.pub?.id ?? "", id: x.id, words, name: words.join(" "), about: about.get(x.id) };
  });
  type X = (typeof all)[number];
  const now = all.filter((x) => x.made.startsWith(Y)), before = all.filter((x) => x.made.startsWith(P));

  const months = [P, Y].flatMap((y) => Array.from({ length: 12 }, (_, i): Launch => {
    const month = `${y}-${String(i + 1).padStart(2, "0")}`, l = (y === Y ? now : before).filter((x) => x.made.startsWith(month)), by = new Map<string, number>();
    for (const x of l) if (x.pub) by.set(x.pub, (by.get(x.pub) ?? 0) + 1);
    const told = l.filter((x) => x.about !== undefined), counts = [...by.values()];
    return { month, launches: l.length, publishers: by.size, many: counts.filter((n) => n >= MANY).reduce((a, b) => a + b, 0), known: counts.reduce((a, b) => a + b, 0), ai: told.filter((x) => AI.test(x.name) || AI.test(x.about!)).length, told: told.length };
  }));

  const pubs = new Map<string, number>(), older = new Set<string>();
  for (const x of now) if (x.pub) pubs.set(x.pub, (pubs.get(x.pub) ?? 0) + 1);
  for (const x of all) if (x.pub && x.made < Y) older.add(x.pub);

  const named = (list: [string, RegExp][], old: X[]): Word[] => list.map(([word, re]) => ({ word, before: old.filter((x) => re.test(x.name)).length, now: now.filter((x) => re.test(x.name)).length }));
  // words by how many publishers used them, so one that launches the same thing fifty times is counted once
  const users = (l: X[]) => {
    const m = new Map<string, Set<string>>();
    for (const x of l) for (const w of new Set(x.words)) if (w.length > 2 && !/^[\d.]+$/.test(w) && !PLAIN.has(w)) (m.get(w) ?? m.set(w, new Set()).get(w)!).add(x.pub || x.id);
    return m;
  };
  const a = users(before), b = users(now), rate = (w: Word) => w.now / now.length / ((w.before + 1) / before.length);
  const word = (w: string): Word => ({ word: w, before: a.get(w)?.size ?? 0, now: b.get(w)?.size ?? 0 });

  const quarters = [1, 2, 3, 4].map((q) => {
    const u = now.filter((x) => Math.ceil(Number(x.made.slice(5, 7)) / 3) === q).map((x) => x.users).sort((x, y) => x - y), over = (t: number) => u.filter((v) => v >= t).length;
    return { q, n: u.length, median: u[Math.floor(u.length / 2)] ?? 0, k: [over(100), over(1000), over(10_000)] as [number, number, number] };
  });
  const old = all.filter((x) => x.made && x.made < Y && x.updated);
  return {
    year, day, last: now.reduce((m, x) => (x.made > m ? x.made : m), ""), listed: all.length, bare: store.filter((x) => !x.cat).length, launched: now.length, before: before.length,
    publishers: pubs.size, single: [...pubs.values()].filter((n) => n === 1).length, fresh: [...pubs.keys()].filter((p) => !older.has(p)).length,
    months, products: named(PRODUCTS, before), subjects: named(SUBJECTS, all.filter((x) => x.made < Y)),
    grew: [...b.keys()].map(word).filter((w) => w.now >= WORD.grew).sort((x, y) => rate(y) - rate(x)).slice(0, WORD.rows),
    faded: [...a.keys()].map(word).filter((w) => w.before >= WORD.faded).sort((x, y) => rate(x) - rate(y)).slice(0, WORD.fadedRows),
    quarters, reached: SIZES.map((t) => now.filter((x) => x.users >= t).length),
    stale: SIZES.map((from, i) => { const l = old.filter((x) => x.users >= from && x.users < (SIZES[i + 1] ?? Infinity)); return { from, n: l.length, one: l.filter((x) => x.updated < Y).length, two: l.filter((x) => x.updated < P).length }; }),
    staleUsers: old.filter((x) => x.users >= 10_000 && x.updated < Y).reduce((n, x) => n + x.users, 0),
  };
}
