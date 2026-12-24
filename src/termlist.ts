/**
 * The lists of terms, a page at a time. What the scan says about its terms is the site's own work, so nobody gets the files
 * it lies in (index/terms.json, index/latest.csv, a day's judged.csv): the Worker reads them, filters, sorts and
 * hands out what one screen shows. How many different terms somebody is shown in a day is counted (seen.ts), by `handed`.
 *
 * termsPage is the Explore page (/api/terms), marksPage the two lists of Today (/api/marks), newOnes the side panel's list
 * (/api/new), and offers what the Following page suggests (/api/suggest). No requests here, so it can be tested.
 */
import { change } from "../web/components/termchart";
import {
  apply, applyBase, called, daysLeft, fromQuery, inBrush, markMoves, mostSimilar, noFilters, PAGE_SIZES, pageOf, SORTS, sortTerms, STATUSES,
  type Status, type Term, type TermSort,
} from "../web/lib/model";
import { matching, worthFollowing, type Suggestion } from "../web/lib/suggest";
import { PLATFORMS } from "./today";
import type { TermIndex } from "./types";

/** How many terms the views that are no table name at once. */
export const SHOWN = {
  side: 12, // beside the map
  dots: 25, // dots of the map that say their term
  lane: 8,
  themes: 60, tiles: 14, few: 4, // the theme map: in all, in one theme when it is the only one, and in one of several
  like: 20, pool: 200,
  compare: 3,
  scans: 7, // how far back Marked looks
  typed: 8, cards: 12, spark: 14,
  fresh: 50, // on the side panel's list
};

export type Row = Term & { trend: number[] };
export type View = "table" | "map" | "lanes" | "themes" | "similar" | "compare";
export const VIEWS: View[] = ["table", "map", "lanes", "themes", "similar", "compare"];

/** A term on the map. One without a name says so by having none: a box drawn around it brings the names. */
export interface Dot { age: number; pace: number; entrants: number; status: Status; score: number; term?: string }
export interface TermsAnswer {
  view: View;
  /** terms in the list, and those that pass the filters */
  total: number; match: number;
  /** how many of each status pass the other filters */
  status: Record<Status, number>;
  /** every theme of the list */
  themes: string[];
  /** a page of the table or of Compare, the list beside the map, or the terms most like `ref` */
  rows: (Row & { match?: number; days?: TermIndex[string] })[];
  page: number;
  dots?: Dot[];
  lanes?: { status: Status; n: number; rows: Row[] }[];
  groups?: { name: string; n: number; rows: Row[] }[];
  ref?: Row | null; pool?: string[];
  /** Compare: the days of the terms asked for, or of the two best */
  picked?: TermIndex;
}

const of = (idx: TermIndex, term: string) => (Object.hasOwn(idx, term) ? idx[term] : undefined);
/** The users trend of each term beside its row. */
export const withTrend = (terms: Term[], idx: TermIndex): Row[] => terms.map((t) => {
  const byDay = of(idx, t.term) ?? {}, { users, du, first } = change(byDay);
  return { ...t, users, du, first, trend: Object.keys(byDay).sort().map((d) => byDay[d][1]) };
});

function sortOf(p: URLSearchParams, first: TermSort): TermSort {
  const key = SORTS.find((k) => k === p.get("sort"));
  return key ? { key, dir: p.get("dir") === "asc" ? 1 : -1 } : first;
}
function pageIn<T>(rows: T[], p: URLSearchParams) {
  const size = PAGE_SIZES.find((n) => String(n) === p.get("size")) ?? PAGE_SIZES[0], at = pageOf(rows.length, Number(p.get("page")), size);
  return { rows: rows.slice(at.from, at.to), page: at.page };
}

/** /api/terms: one view of a list. `before` is the scan before it, to say what changed. */
export function termsPage(p: URLSearchParams, list: Term[], before: Term[] | null, idx: TermIndex): TermsAnswer {
  const all = withTrend(markMoves(list, before), idx), f = fromQuery(p), view = VIEWS.find((v) => v === p.get("view")) ?? "table";
  const rows = sortTerms(apply(all, f), { key: "score", dir: -1 }), others = applyBase(all, { ...f, status: [...STATUSES] }).filter((t) => inBrush(t, f.brush));
  const out: TermsAnswer = {
    view, total: all.length, match: rows.length, rows: [], page: 0,
    status: Object.fromEntries(STATUSES.map((s) => [s, others.filter((t) => t.status === s).length])) as Record<Status, number>,
    themes: [...new Set(all.map((t) => t.theme))].sort((a, b) => Number(a === "Other") - Number(b === "Other") || a.localeCompare(b)),
  };
  if (view === "table") return { ...out, ...pageIn(sortTerms(rows, sortOf(p, { key: "score", dir: -1 })), p) };
  if (view === "map") {
    const named = new Set(rows.filter((t) => t.entrants > 0).slice(0, SHOWN.dots));
    return { ...out, rows: rows.slice(0, SHOWN.side), dots: applyBase(all, f).filter((t) => t.entrants > 0)
      .map((t) => ({ age: t.age, pace: t.pace, entrants: t.entrants, status: t.status, score: t.score, ...(named.has(t) && { term: t.term }) })) };
  }
  if (view === "lanes") return { ...out, lanes: STATUSES.filter((s) => f.status.includes(s)).map((status) => {
    const cards = rows.filter((t) => t.status === status).sort((a, b) => Number(!!b.moved) - Number(!!a.moved) || b.score - a.score);
    return { status, n: cards.length, rows: cards.slice(0, SHOWN.lane) };
  }) };
  if (view === "themes") {
    const groups = new Map<string, Row[]>();
    for (const t of rows) groups.set(t.theme, [...(groups.get(t.theme) ?? []), t]);
    const each = groups.size > 1 ? SHOWN.few : SHOWN.tiles;
    let left = SHOWN.themes;
    // rows are the best first, so a theme's first one has its highest score
    return { ...out, groups: [...groups].sort((a, b) => Number(a[0] === "Other") - Number(b[0] === "Other") || b[1][0].score - a[1][0].score).map(([name, ts]) => {
      const tiles = [...ts].sort((a, b) => b.pace - a.pace || b.score - a.score).slice(0, Math.min(each, left));
      left -= tiles.length;
      return { name, n: ts.length, rows: tiles };
    }) };
  }
  if (view === "similar") {
    const pool = sortTerms(all.filter((t) => t.entrants > 0), { key: "score", dir: -1 }), ref = pool.find((t) => t.term === p.get("ref")) ?? pool[0] ?? null;
    return { ...out, ref, rows: ref ? mostSimilar(rows, ref, SHOWN.like) : [], pool: pool.slice(0, SHOWN.pool).map((t) => t.term).sort((a, b) => a.localeCompare(b)) };
  }
  const asked = p.getAll("t").filter((t) => of(idx, t)).slice(0, SHOWN.compare), picks = asked.length ? asked : rows.slice(0, 2).map((t) => t.term).filter((t) => of(idx, t));
  const at = pageIn([...rows].sort((a, b) => (b.du ?? 0) - (a.du ?? 0) || b.score - a.score), p);
  return { ...out, page: at.page, rows: at.rows.map((t) => ({ ...t, days: of(idx, t.term) ?? {} })), picked: Object.fromEntries(picks.map((t) => [t, idx[t]])) };
}

// ---------------------------------------------------------------- Today

export type MarkRow = Row & { /** the scan that called it */ on?: string };
/** marked, terms: how many each list has for the platform. */
export interface MarksAnswer { marked: number; terms: number; rows: MarkRow[]; page: number }

/** Does a term name the platform? The platform's words, whole, in the term. */
const termOn = (term: string, key: string) => {
  const s = ` ${term.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return !!PLATFORMS.find((x) => x.key === key)?.words.some((w) => s.includes(` ${w} `));
};

/**
 * /api/marks: list=marked, every term one of the last scans called Build now or Watch, with its newest call; list=terms, the latest
 * scan's terms with the usual filters, a marked one also when its status is filtered out. Neither: only how many there are.
 * `scans`: the last days, the newest first.
 */
export function marksPage(p: URLSearchParams, scans: { day: string; terms: Term[] }[], latest: string, idx: TermIndex): MarksAnswer {
  const host = p.get("host") ?? "", mine = (t: Term) => !host || termOn(t.term, host), seen = new Set<string>(), marked: (Term & { on: string })[] = [];
  for (const { day, terms } of scans) for (const t of terms) if (called(t) && !seen.has(t.term)) { seen.add(t.term); if (mine(t)) marked.push({ ...t, on: day }); }
  const last = scans.find((s) => s.day === latest)?.terms ?? [], shown = new Set(apply(last, noFilters())), terms = last.filter((t) => (called(t) || shown.has(t)) && mine(t));
  const list = p.get("list"), counts = { marked: marked.length, terms: terms.length };
  if (list !== "marked" && list !== "terms") return { ...counts, rows: [], page: 0 };
  const rows: MarkRow[] = withTrend(list === "marked" ? marked : terms, idx);
  return { ...counts, ...pageIn(sortTerms(rows, sortOf(p, { key: list === "marked" ? "verdict" : "score", dir: -1 })), p) };
}

// ---------------------------------------------------------------- the side panel

/** One line of the side panel's list. */
export interface NewTerm { term: string; status: Status; early: number; age: number | null; entrants: number; daysLeft: number | null }
/** The answer of /api/new. n: how many there are; terms: the best SHOWN.fresh of them, none where only the number was asked for (count=1). */
export interface NewAnswer { day: string | null; n: number; terms: NewTerm[] }

/** The terms the scan of `day` checked for the first time, the best score first. */
export function newOnes(idx: TermIndex, day: string, list: Term[]): NewTerm[] {
  return list.filter((t) => Object.keys(of(idx, t.term) ?? {}).sort()[0] === day)
    .map((t) => ({ term: t.term, status: t.status, early: Math.round(t.score), age: t.entrants > 0 ? t.age : null, entrants: t.entrants, daysLeft: daysLeft(t) }))
    .sort((a, b) => b.early - a.early || (a.term < b.term ? -1 : 1));
}

// ---------------------------------------------------------------- Following

/** A suggestion with the users of its biggest new extension on its last days. */
export type Offer = Suggestion & { trend: number[] };
/** /api/suggest: what matches the text, or what is worth a look when there is none, without the terms followed already. */
export function offers(idx: TermIndex, typed: string, followed: string[]): Offer[] {
  const list = typed.trim() ? matching(idx, typed, followed, SHOWN.typed) : worthFollowing(idx, followed, SHOWN.cards);
  return list.map((x) => ({ ...x, trend: Object.keys(idx[x.term]).filter((d) => idx[x.term][d][0] > 0).sort().slice(-SHOWN.spark).map((d) => idx[x.term][d][2]) }));
}

/** Every term an answer says something about: names in the menus alone are on the public pages too. */
export function handed(a: Partial<TermsAnswer>): string[] {
  return [...new Set([
    ...(a.rows ?? []), ...(a.lanes ?? []).flatMap((l) => l.rows), ...(a.groups ?? []).flatMap((g) => g.rows), ...(a.ref ? [a.ref] : []), ...(a.dots ?? []),
  ].flatMap((t) => t.term ?? []).concat(Object.keys(a.picked ?? {})))];
}
