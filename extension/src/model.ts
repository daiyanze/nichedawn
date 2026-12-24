/**
 * One reading of a term, as the panel shows it, from either of the site's two sources:
 *
 * - the daily scan (a term it has checked): /data/index/terms.json says on which days, that day's
 *   /data/runs/<day>/judged.csv gives status, early score, age, entrants and the leader's pace, and
 *   /data/runs/<day>/briefs.json the biggest extensions, days left and the openings;
 * - the instant check (/api/check?term=), for a term no scan has checked: the same rules on the
 *   extensions whose name has the term, answered by the Worker (src/live.ts CheckResult).
 *
 * No DOM and no chrome.* here, so it is tested with plain data.
 */
import type { Brief } from "../../src/brief";
import type { CheckResult } from "../../src/live";
import type { Status } from "../../src/score";
import type { Gap, TermIndex, VerdictKind } from "../../src/types";
import type { Term } from "../../web/lib/model";
import { MAX_RIVALS } from "./config";

export interface Rival {
  id: string;
  name: string;
  users: number;
  /** YYYY-MM-DD the extension launched, when known */
  launched: string | null;
}

export interface Reading {
  term: string;
  /** "scan": the daily scan of `day`; "live": the instant check on the name list of `day` */
  source: "scan" | "live";
  day: string;
  status: Status;
  /** 0–100 */
  early: number;
  verdict: VerdictKind;
  /** days before the rules call the term late; null when no extension launched in the last 120 days has it */
  daysLeft: number | null;
  /** days since the first new entrant launched, and that day; null with no entrant */
  age: number | null;
  firstSeen: string | null;
  /** extensions with the term launched in the last 120 days */
  entrants: number;
  /** extensions with the term in their name, any age */
  matched: number;
  /** the biggest extension with the term */
  leader: { name: string; users: number } | null;
  /** the leader's user count against the reading at least a week before (or the earliest one); null without one */
  growth: { pct: number; days: number } | null;
  /** users the leading new entrant gained a day since launch */
  pace: number;
  rivals: Rival[];
  /** the openings the store data shows, in the site's English */
  weak: string[];
  hints: string[];
  flags: string[];
  gap: Gap | null;
  /** instant check only: not every matching extension could be counted, or the store throttled the reads */
  partial?: boolean;
  busy?: boolean;
}

const DAY = 864e5;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** The last day the scan checked a term, or null. */
export const lastDay = (idx: TermIndex, term: string): string | null => Object.keys(idx[term] ?? {}).sort().pop() ?? null;

/** Terms the scan checked for the first time on `day` (the newest scan day): "today's new terms". */
export function newTerms(idx: TermIndex, day: string): string[] {
  return Object.entries(idx).filter(([, byDay]) => Object.keys(byDay).sort()[0] === day).map(([t]) => t);
}

/** The newest scan day in days.json. */
export const latestDay = (days: Record<string, unknown>): string | null => Object.keys(days).sort().pop() ?? null;

/**
 * The change of the new entrants' leader over about a week, from terms.json: the reading on `day`
 * against the last one at least 7 days earlier, else the earliest one before `day`.
 */
export function weekGrowth(idx: TermIndex, term: string, day: string): { pct: number; days: number; users: number } | null {
  const byDay = idx[term];
  const now = byDay?.[day];
  if (!now || now[2] <= 0) return null;
  const before = Object.keys(byDay).filter((d) => d < day).sort();
  if (!before.length) return null;
  const weekAgo = addDays(day, -7);
  const from = [...before].reverse().find((d) => d <= weekAgo) ?? before[0];
  const was = byDay[from][2];
  if (was <= 0) return null;
  return { pct: Math.round(((now[2] - was) / was) * 1000) / 10, days: daysBetween(from, day), users: now[2] };
}

const rivalsOf = (b: Brief | undefined, day: string): Rival[] =>
  (b?.rivals ?? []).slice(0, MAX_RIVALS).map((r) => ({ id: r.id, name: r.name, users: r.users, launched: r.age === null ? null : addDays(day, -r.age) }));

/** A reading from the scan of `day`: the term's row of that day's judged.csv and its brief. */
export function fromScan(term: string, day: string, row: Term, brief: Brief | undefined, idx: TermIndex): Reading {
  const rivals = rivalsOf(brief, day);
  const leader = rivals[0] ? { name: rivals[0].name, users: rivals[0].users } : null;
  const g = weekGrowth(idx, term, day);
  const hasEntrants = row.entrants > 0;
  return {
    term, source: "scan", day, status: row.status, early: Math.round(row.score), verdict: (row.verdict || "SKIP") as VerdictKind,
    daysLeft: brief?.days_left ?? null,
    age: hasEntrants ? row.age : null, firstSeen: hasEntrants ? addDays(day, -row.age) : null,
    entrants: row.entrants, matched: brief?.matched ?? row.entrants,
    leader,
    // the growth is the new entrants' leader's; show it only when that is the biggest extension too
    growth: g && leader && g.users === leader.users ? { pct: g.pct, days: g.days } : null,
    pace: row.pace, rivals,
    weak: brief?.weak ?? [], hints: brief?.hints ?? [], flags: brief?.flags ?? [], gap: brief?.gap ?? null,
  };
}

/** A reading from the instant check. */
export function fromCheck(c: CheckResult): Reading {
  const v = c.verdict, b = c.brief, rivals = rivalsOf(b, c.day);
  const hasEntrants = v.entrants > 0;
  return {
    term: c.term, source: "live", day: c.day, status: v.status, early: Math.round(v.early), verdict: v.verdict,
    daysLeft: b.days_left, age: hasEntrants ? v.wave_days : null, firstSeen: hasEntrants ? addDays(c.day, -v.wave_days) : null,
    entrants: v.entrants, matched: c.matched,
    leader: rivals[0] ? { name: rivals[0].name, users: rivals[0].users } : null,
    growth: null, pace: v.leader_pace, rivals,
    weak: b.weak, hints: b.hints, flags: b.flags, gap: c.gap ?? b.gap,
    partial: c.partial, busy: c.busy || c.capped,
  };
}

/** One line of today's list. */
export interface NewTerm { term: string; status: Status; early: number; age: number | null; entrants: number; daysLeft: number | null }

export function todayList(terms: string[], rows: Map<string, Term>, briefs: Record<string, Brief>): NewTerm[] {
  return terms.flatMap((t) => {
    const r = rows.get(t);
    if (!r) return [];
    return [{ term: t, status: r.status, early: Math.round(r.score), age: r.entrants > 0 ? r.age : null, entrants: r.entrants, daysLeft: briefs[t]?.days_left ?? null }];
  }).sort((a, b) => b.early - a.early || (a.term < b.term ? -1 : 1));
}
