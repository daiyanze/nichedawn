/**
 * What the Terms page works on: one row per checked term, with a status, a 0–100 early score and a theme.
 * Status, score and tags come from the scan (src/score.ts) through the day's judged.csv; the theme is worked out here. No DOM in this file, so the rules can be tested.
 */
import { HOSTS, JUDGE as J } from "../../src/config";
import { earlyParts, earlyScore, statusOf, STATUSES, type Status } from "../../src/score";
import type { Brief } from "../../src/brief";
import type { TermIndex } from "../../src/types";
import type { Fate, StoreFate } from "../../src/fate";
import type { Few } from "../../src/few";
import { daysLeft as clock } from "../../src/record";

export { STATUSES, NEW_DAYS, earlyScore, statusOf, type Status } from "../../src/score";

export interface Term {
  term: string;
  status: Status;
  score: number;
  /** days since the first entrant launched */
  age: number;
  /** users the leader gained per day */
  pace: number;
  followerPace: number;
  entrants: number;
  leader: string;
  leaderUsers: number;
  /** relevant extensions with 10,000+ users */
  big: number;
  verdict: string;
  reasons: string;
  theme: string;
  /** what the score is made of: how early (0–40), leader growth (0–40), room for followers (0 or 20) */
  parts: { early: number; growth: number; followers: number };
  /** facts about the term from the scan (see src/score.ts tagsOf); empty for days scanned before it wrote them */
  tags: string[];
  /** publishers with a growing new extension; missing on days scanned before it was counted */
  growing?: number;
  /** set by markMoves: what changed since the previous scan */
  moved?: string;
  /** the scan this row is from, in the all-terms list (data/index/latest.csv) */
  seen?: string;
  /** from the trend index (Explore): users of new entrants now, their change over the last three checks, the first day checked */
  users?: number;
  du?: number;
  first?: string;
  /** the same users on each day a scan checked it, oldest first */
  trend?: number[];
  /** the score on each day a scan judged it, up to the day this row is from, oldest first (scoresTo) */
  scores?: number[];
}

/** RFC 4180 CSV -> rows of strings. */
export function parseCsv(t: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') {
        if (t[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const num = (s: string | undefined) => {
  const v = Number(s);
  return Number.isFinite(v) ? v : 0;
};

const HOSTS_LONGEST_FIRST = [...HOSTS].sort((a, b) => b.length - a.length);

/** The product a term is about (the longest known product name in it), or "Other". */
export function themeOf(term: string): string {
  const t = ` ${term.toLowerCase()} `;
  for (const h of HOSTS_LONGEST_FIRST) if (t.includes(` ${h} `)) return h;
  return "Other";
}

/** judged.csv text -> terms. Unknown or missing columns read as 0 / "". */
export function termsFromCsv(text: string): Term[] {
  const rows = parseCsv(text);
  const head = rows.shift() ?? [];
  const col = (r: string[], k: string) => r[head.indexOf(k)] ?? "";
  return rows.filter((r) => col(r, "term")).map((r) => {
    const leader = col(r, "leader");
    const m = leader.match(/^(.*) \((\d+), -?\d+d\)$/);
    const age = num(col(r, "wave_days")), pace = num(col(r, "leader_pace")), followerPace = num(col(r, "best_follower_pace"));
    const entrants = num(col(r, "entrants")), big = num(col(r, "n_10k_plus")), reasons = col(r, "reasons");
    return {
      term: col(r, "term"), verdict: col(r, "verdict"), reasons, age, pace, followerPace, entrants, big,
      leader: m ? m[1] : leader, leaderUsers: m ? num(m[2]) : num(col(r, "max_users_relevant")),
      // the scan writes status, early and tags since 2026-12-19; older days are worked out here by the same rules
      score: col(r, "early") !== "" ? num(col(r, "early")) : earlyScore(age, pace, followerPace, entrants),
      status: (STATUSES as readonly string[]).includes(col(r, "status")) ? (col(r, "status") as Status) : statusOf({ big, reasons, entrants, age, pace }),
      tags: col(r, "tags") ? col(r, "tags").split("|") : [],
      parts: col(r, "s_early") !== "" ? { early: num(col(r, "s_early")), growth: num(col(r, "s_growth")), followers: num(col(r, "s_followers")) }
        : earlyParts(age, pace, followerPace, entrants),
      theme: themeOf(col(r, "term")),
      ...(col(r, "growing") !== "" ? { growing: num(col(r, "growing")) } : {}),
      ...(col(r, "day") ? { seen: col(r, "day") } : {}),
    };
  });
}

/** Note on each term what changed since the previous scan: first time checked, or a different status. */
export function markMoves<T extends Term>(today: T[], previous: Term[] | null): T[] {
  if (!previous) return today;
  const was = new Map(previous.map((t) => [t.term, t.status]));
  return today.map((t) => {
    const p = was.get(t.term);
    const moved = p === undefined ? "First checked today" : p !== t.status ? `Was ${p} yesterday` : undefined;
    return moved ? { ...t, moved } : t;
  });
}

/** Build now 2, Watch 1, anything else 0: the scan's marked terms sort above the rest. */
export const called = (t: { verdict: string }) => (t.verdict === "GO" ? 2 : t.verdict === "WATCH" ? 1 : 0);

/** The order of a table of terms: a column up (1) or down (-1); of equals the best score first. */
export type TermSort = { key: keyof Term; dir: number };
/** The columns a table of terms can be sorted by. */
export const SORTS = ["term", "verdict", "status", "score", "users", "du", "age", "entrants", "leaderUsers", "pace"] as const satisfies readonly (keyof Term)[];
export function sortTerms<T extends Term>(terms: T[], { key, dir }: TermSort): T[] {
  const val = (t: Term) => (key === "verdict" ? called(t) : ((t[key] ?? 0) as string | number));
  return [...terms].sort((a, b) => { const A = val(a), B = val(b); return (A < B ? -1 : A > B ? 1 : 0) * dir || b.score - a.score || (a.term < b.term ? -1 : 1); });
}

/** What each tag of the scan says, in words for a reader. Unknown tags are shown as they are. */
export const TAG_LABEL: Record<string, string> = {
  "restricted": "Restricted category", "needs-device": "Needs a device to test", "single-publisher": "One publisher only",
  "no-follower": "No follower yet", "followers-growing": "Followers growing", "followers-stuck": "Followers stuck",
};
export const tagLabel = (tag: string) => TAG_LABEL[tag] ?? tag;

/** The three parts of a score as one line. */
export const partsText = (t: Pick<Term, "parts">) =>
  `How early ${t.parts.early} of 40 · leader growth ${t.parts.growth} of 40 · room for followers ${t.parts.followers} of 20`;

// ---------------------------------------------------------------- in plain words

/** Days left until a term is too old for Build now; 0 when it already is, null when nobody has entered. */
export const daysLeft = (t: Pick<Term, "age" | "entrants">) => (t.entrants > 0 ? clock(t.age) : null);

const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * One term in two short sentences a newcomer can read without knowing the columns:
 * what is there now, and how much time is left.
 */
export function plain(t: Term): { now: string; window: string } {
  if (t.entrants <= 0) return { now: "No new extension uses this term in its name yet.", window: "Nothing to measure: either nobody has moved, or there is no demand." };
  const pace = Math.round(t.pace);
  const now = `First appeared ${plural(t.age, "day")} ago. ${plural(t.entrants, "extension")} so far; the biggest has ${plural(Math.round(t.leaderUsers), "user")}` +
    (pace > 0 ? ` and gains about ${pace.toLocaleString("en-US")} a day.` : ".");
  const left = daysLeft(t)!;
  const window = t.status === "Taken" ? "Taken: an extension with 10,000+ users already owns this term."
    : t.status === "Suspected spam" ? "Looks like spam: many near-identical extensions with almost no users."
    : t.status === "Crowded" ? "Crowded: ten or more extensions already share this term."
    : left > 0 ? `About ${plural(left, "day")} left to be early.`
    : "Past the early window: launches this late did about half as well over the past year.";
  return { now, window };
}

/** A scan day with its terms, newest day first when passed to pickToday. */
export interface DayTerms { day: string; terms: Term[] }
export interface Pick3 extends Term { day: string; open: boolean; fits: boolean }

/** What a visitor said about themselves on the home page. Every field has an "any" value, the default. */
export interface Prefs {
  /** products they know (themes); empty = any */
  themes: string[];
  /** how long they need to build, as the days that must be left: 0 = any */
  needDays: number;
  /** the most extensions they are willing to be up against: Infinity = any */
  maxRivals: number;
}
export const NO_PREFS: Prefs = { themes: [], needDays: 0, maxRivals: Infinity };
export const hasPrefs = (p: Prefs) => p.themes.length > 0 || p.needDays > 0 || Number.isFinite(p.maxRivals);
export const fitsPrefs = (t: Term, p: Prefs) =>
  (!p.themes.length || p.themes.includes(t.theme)) && (daysLeft(t) ?? 0) >= p.needDays && t.entrants <= p.maxRivals;

/** Prefs to and from the text kept in the browser. Anything unreadable becomes "any". */
export const prefsToText = (p: Prefs) => JSON.stringify({ t: p.themes, d: p.needDays, r: Number.isFinite(p.maxRivals) ? p.maxRivals : null });
export function prefsFromText(s: string | null): Prefs {
  try {
    const o = JSON.parse(s ?? "") as { t?: unknown; d?: unknown; r?: unknown };
    return {
      themes: Array.isArray(o.t) ? o.t.filter((x): x is string => typeof x === "string") : [],
      needDays: typeof o.d === "number" && o.d > 0 ? o.d : 0,
      maxRivals: typeof o.r === "number" && o.r >= 0 ? o.r : Infinity,
    };
  } catch {
    return { ...NO_PREFS };
  }
}

/**
 * The terms most worth building right now. Terms the scan called GO come first, then WATCH, then the
 * rest that are new or heating; inside each, the best score first. A term whose window is still open
 * comes before one whose window has closed. The newest scan is used first; older scans only fill the
 * places it leaves empty, and their terms are aged by the days since, so a window that has closed in
 * the meantime reads as closed. With prefs, terms that fit them are taken first, from any scan, within
 * the open ones and again within the closed ones, and are marked; the rest fill what is left, so prefs
 * never leave the list empty.
 */
export function pickToday(days: DayTerms[], n = 3, prefs: Prefs = NO_PREFS): Pick3[] {
  const called = (t: Term) => (t.verdict === "GO" ? 2 : t.verdict === "WATCH" ? 1 : 0);
  const buildable = (t: Term) => t.entrants > 0 && (called(t) > 0 || t.status === "New" || t.status === "Heating");
  const wanted = hasPrefs(prefs), fit = (t: Term) => wanted && fitsPrefs(t, prefs);
  const newest = days[0]?.day ?? "";
  const aged = days.map(({ day, terms }) => {
    const since = Math.max(0, Math.round((Date.parse(newest) - Date.parse(day)) / 864e5)) || 0;
    return { day, terms: since ? terms.map((t) => (t.entrants > 0 ? { ...t, age: t.age + since } : t)) : terms };
  });
  const out: Pick3[] = [];
  const take = (open: boolean, onlyFit: boolean) => {
    if (out.length >= n) return;
    const seen = new Set(out.map((t) => t.term));
    for (const { day, terms } of aged) {
      for (const t of terms.filter((t) => buildable(t) && (daysLeft(t)! > 0) === open && (!onlyFit || fit(t))).sort((a, b) => called(b) - called(a) || b.score - a.score)) {
        if (out.length >= n) return;
        if (!seen.has(t.term)) { seen.add(t.term); out.push({ ...t, day, open, fits: fit(t) }); }
      }
      // a term seen on a newer day is not offered again from an older one, whatever became of it
      for (const t of terms) seen.add(t.term);
    }
  };
  if (wanted) take(true, true);
  take(true, false);
  if (wanted) take(false, true);
  take(false, false);
  return out;
}

// ---------------------------------------------------------------- filters

/** A box on the map, in the data's own units so it reads as a rule and survives in a link. */
export interface Brush { ageMin: number; ageMax: number; paceMin: number; paceMax: number }

export interface Filters {
  status: Status[];
  min: number;
  q: string;
  theme: string;
  brush: Brush | null;
}

export const DEFAULT_STATUS: Status[] = ["New", "Heating", "Crowded", "Taken"];
export const noFilters = (): Filters => ({ status: [...DEFAULT_STATUS], min: 0, q: "", theme: "", brush: null });
export const SWEET_SPOT: Brush = { ageMin: 0, ageMax: J.lateDays, paceMin: J.followerPace, paceMax: Infinity };

export const inBrush = (t: Pick<Term, "age" | "pace">, b: Brush | null) =>
  !b || (t.age >= b.ageMin && t.age <= b.ageMax && t.pace >= b.paceMin && t.pace <= b.paceMax);

/** Every filter except the map box: the dots the map draws. */
export function applyBase<T extends Term>(terms: T[], f: Filters): T[] {
  const q = f.q.trim().toLowerCase();
  return terms.filter((t) => f.status.includes(t.status) && t.score >= f.min && (!f.theme || t.theme === f.theme) && (!q || t.term.includes(q)));
}

export const apply = <T extends Term>(terms: T[], f: Filters) => applyBase(terms, f).filter((t) => inBrush(t, f.brush));

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Filters -> the query string that reproduces them. Defaults are left out, so a plain link stays plain. */
export function toQuery(f: Filters, p = new URLSearchParams()): URLSearchParams {
  for (const k of ["status", "min", "q", "theme", "box"]) p.delete(k);
  const same = f.status.length === DEFAULT_STATUS.length && DEFAULT_STATUS.every((s) => f.status.includes(s));
  if (!same) p.set("status", STATUSES.filter((s) => f.status.includes(s)).map((s) => STATUSES.indexOf(s)).join("") || "-");
  if (f.min > 0) p.set("min", String(f.min));
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.theme) p.set("theme", f.theme);
  if (f.brush) p.set("box", [f.brush.ageMin, f.brush.ageMax, f.brush.paceMin, Number.isFinite(f.brush.paceMax) ? f.brush.paceMax : ""].map((v) => (v === "" ? "" : r1(v as number))).join("~"));
  return p;
}

export function fromQuery(p: URLSearchParams): Filters {
  const f = noFilters();
  const st = p.get("status");
  if (st !== null) f.status = [...st].map((c) => STATUSES[Number(c)]).filter((s): s is Status => s !== undefined);
  f.min = Math.max(0, Math.min(100, num(p.get("min") ?? "0")));
  f.q = p.get("q") ?? "";
  f.theme = p.get("theme") ?? "";
  const box = p.get("box")?.split("~");
  if (box && box.length === 4) {
    const [a0, a1, p0] = box.slice(0, 3).map(num);
    f.brush = { ageMin: a0, ageMax: a1, paceMin: p0, paceMax: box[3] === "" ? Infinity : num(box[3]) };
  }
  return f;
}

/** The box in words. */
export function brushText(b: Brush): string {
  const age = b.ageMin > 0 ? `first entrant ${r1(b.ageMin)}–${r1(b.ageMax)} days ago` : `first entrant at most ${r1(b.ageMax)} days ago`;
  const pace = Number.isFinite(b.paceMax) ? `leader gaining ${r1(b.paceMin)}–${r1(b.paceMax)} users a day` : `leader gaining at least ${r1(b.paceMin)} users a day`;
  return `${age}, ${pace}`;
}

// ---------------------------------------------------------------- paging

/** Which rows page `page` (from 0) holds: rows [from, to). A page past the end becomes the last page. */
export function pageOf(total: number, page: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.max(0, Math.min(Math.floor(page) || 0, pages - 1));
  return { page: p, pages, from: Math.min(p * size, total), to: Math.min((p + 1) * size, total) };
}

// ---------------------------------------------------------------- more like this

/**
 * How much a term resembles the reference today, 0–100: leader growth (log scale), number of entrants
 * and age. A plain distance, not a model.
 */
export function similarity(t: Term, ref: Term): number {
  const d = 28 * Math.abs(Math.log10((t.pace + 1) / (ref.pace + 1))) + 6 * Math.abs(t.entrants - ref.entrants) + 1.2 * Math.abs(t.age - ref.age);
  return Math.max(0, Math.min(100, Math.round(100 - d)));
}

export function mostSimilar<T extends Term>(terms: T[], ref: Term, n = 20): (T & { match: number })[] {
  return terms.filter((t) => t.term !== ref.term && t.entrants > 0).map((t) => ({ ...t, match: similarity(t, ref) }))
    .sort((a, b) => b.match - a.match || b.score - a.score).slice(0, n);
}

/**
 * Each term's status and early score on every day a scan judged it: term → day → [status, early score], and for a day judged by older
 * rules the score that today's rules give it.
 */
export type TermHistory = Record<string, Record<string, [Status, number, number?]>>;

/**
 * A term's score day by day, up to and with `end`. All by the same rules, or a change of the rules reads as a change of the term: today's
 * when the last day was judged by them, or else those of the time. So the last score is always the one the scan of that day gave.
 */
export function scoresTo(h: TermHistory[string] | undefined, end = "9999"): { day: string; score: number }[] {
  const days = Object.keys(h ?? {}).filter((d) => d <= end).sort(), last = days[days.length - 1];
  return days.map((day) => ({ day, score: (h![last][2] === undefined ? h![day][2] : undefined) ?? h![day][1] }));
}

/** The answer of /api/term: the latest brief with its day (null: no scan wrote one), the term's part of the history, of the readings (index/terms.json) and of the latest list, how the extensions with it did beside the whole store, and which of the brief's have few ratings for their users. */
export interface TermAnswer { day: string | null; brief: Brief | null; history: TermHistory[string]; days: TermIndex[string]; row: Term | null; fate?: Fate | null; store?: StoreFate | null; few?: Record<string, Few> | null }

/** The history from the judged.csv of each day (written at build time as data/index/history.json). */
export function historyIndex(days: { day: string; csv: string }[]): TermHistory {
  const out: TermHistory = {};
  for (const { day, csv } of [...days].sort((a, b) => (a.day < b.day ? -1 : 1))) {
    // a scan judges all its terms by one version of the rules; the first version did not write which
    const [head = [], first = []] = parseCsv(csv.split("\n", 2).join("\n")), old = Number(first[head.indexOf("rule")] || 1) !== J.rule;
    for (const t of termsFromCsv(csv)) (out[t.term] ??= {})[day] = old ? [t.status, Math.round(t.score), earlyScore(t.age, t.pace, t.followerPace, t.entrants)] : [t.status, Math.round(t.score)];
  }
  return out;
}

/** Every term judged in the given days, each once from the latest day that judged it, with that day in a last column `day`. */
export function latestRows(days: { day: string; csv: string }[]): string[][] {
  let head: string[] = [];
  const last = new Map<string, { h: string[]; r: string[]; day: string }>();
  for (const { day, csv } of [...days].sort((a, b) => (a.day < b.day ? -1 : 1))) {
    const rows = parseCsv(csv), h = rows.shift() ?? [];
    if (h.length > head.length) head = h;
    const ti = h.indexOf("term");
    for (const r of rows) if (r[ti]) last.set(r[ti], { h, r, day });
  }
  // a day written before the scan added a column leaves that cell empty
  return [[...head, "day"], ...[...last.values()].map(({ h, r, day }) => [...head.map((k) => (h.includes(k) ? r[h.indexOf(k)] : "")), day])];
}
