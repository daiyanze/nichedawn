/** Which terms the Following page offers: the ones the scan has readings of, matched to what is typed, or the ones worth a look when nothing is. The Worker asks this (src/termlist.ts). No DOM here, so it can be tested. */
import { toks } from "../../src/check";
import { CHECK } from "../../src/config";
import type { TermIndex } from "../../src/types";

/** users: of its biggest new extension. gain: what that one gained in the last week, from the first day there was one. call: G, W or S. */
export interface Suggestion { term: string; users: number; gain: number; call: string }

const WEEK = 7, MIN_READINGS = 3;
const before = (day: string, n: number) => new Date(Date.parse(day) - n * 864e5).toISOString().slice(0, 10);
const newest = (idx: TermIndex) => Object.values(idx).reduce((d, days) => Object.keys(days).reduce((a, b) => (b > a ? b : a), d), "");

function look(idx: TermIndex, term: string, from: string): Suggestion & { last: string; n: number; entrants: number; taken: boolean } {
  const at = idx[term], days = Object.keys(at).sort(), last = days[days.length - 1], week = days.filter((d) => d >= from && at[d][0] > 0), now = at[last];
  return { term, users: now[2], gain: week.length ? now[2] - at[week[0]][2] : 0, call: now[4], last, n: week.length, entrants: now[0], taken: week.some((d) => at[d][3] > 0) };
}
const plain = ({ term, users, gain, call }: Suggestion): Suggestion => ({ term, users, gain, call });
const others = (idx: TermIndex, followed: string[]) => {
  const had = new Set(followed.map((t) => toks(t).join(" ")));
  return Object.keys(idx).filter((t) => !had.has(toks(t).join(" ")));
};

/** Nothing typed: what the last scans call Build now or Watch, then the terms whose biggest new extension gained the most users in a week. Not one that was taken in that week, as its number falls when the big one leaves the readings, or one read too few times to tell. */
export function worthFollowing(idx: TermIndex, followed: string[], n: number): Suggestion[] {
  const day = newest(idx);
  if (!day) return [];
  const from = before(day, WEEK), called = (x: Suggestion) => Number(x.call === "G") * 2 + Number(x.call === "W");
  return others(idx, followed).map((t) => look(idx, t, from))
    .filter((x) => x.last >= before(day, 2) && x.entrants > 0 && !x.taken && (called(x) > 0 || (x.n >= MIN_READINGS && x.gain > 0)))
    .sort((a, b) => called(b) - called(a) || b.gain - a.gain || b.users - a.users).slice(0, n).map(plain);
}

/** The n terms on the cards after one of them is followed: the others stay where they were, and the next best takes the place that is free. */
export function inPlace<T extends Suggestion>(best: T[], shown: string[], n: number): T[] {
  const by = new Map(best.map((x) => [x.term, x])), next = best.filter((x) => !shown.includes(x.term));
  return Array.from({ length: n }, (_, i) => by.get(shown[i]) ?? next.shift()).filter((x): x is T => !!x);
}

/** The terms that have what is typed: at their start, then at the start of a word, then anywhere; of equals the one with more users first. */
export function matching(idx: TermIndex, typed: string, followed: string[], n: number): Suggestion[] {
  const q = toks(typed).join(" "), day = newest(idx);
  if (!q || !day) return [];
  const from = before(day, WEEK);
  return others(idx, followed).map((t) => [` ${toks(t).join(" ")}`.indexOf(` ${q}`), t] as const)
    .map(([at, t]) => [at === 0 ? 0 : at > 0 ? 1 : toks(t).join(" ").includes(q) ? 2 : 3, t] as const).filter(([r]) => r < 3)
    .map(([r, t]) => ({ r, ...look(idx, t, from) }))
    .sort((a, b) => a.r - b.r || b.users - a.users || a.term.localeCompare(b.term)).slice(0, n).map(plain);
}

/** The term as it is followed, or null for what the scan could never check (as cleanTerm in src/live.ts): nothing in letters and digits, or too long. */
export function termOf(typed: string): string | null {
  const w = toks(typed), t = w.join(" ");
  return t.length >= 2 && w.length <= CHECK.maxWords && t.length <= CHECK.maxChars ? t : null;
}
