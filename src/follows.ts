/**
 * The list a person follows, kept with their account (table `follows` of the accounts database), so that it is the same on
 * every device. The pages send what was added and what was dropped, never the whole list: two devices cannot undo each other.
 * The scan checks the followed terms (followedTerms, pipeline.ts) and reads the followed extensions every day. It is given the
 * terms and ids alone: nothing the scan writes says that one is followed, or by whom.
 */
import type { AccountsDb } from "./auth";
import { toks } from "./check";
import { SCAN } from "./config";
import { FOLLOW_MAX, ITEM_ID } from "./follow";
import { CheckError, cleanTerm } from "./live";
import type { Followed } from "./me";
import type { TermIndex } from "./types";

const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

/** The list, the newest first. */
export async function listOf(db: AccountsDb, user: string): Promise<Followed> {
  const rows = await all<{ kind: string; key: string }>(db, "SELECT kind, key FROM follows WHERE user_id = ? ORDER BY at DESC, key", user);
  const of = (k: string) => rows.filter((r) => r.kind === k).map((r) => r.key);
  return { t: of("t"), i: of("i") };
}

/** What a page sent, as it may be kept: terms in lower case with single spaces, extensions by their id; the rest is dropped. */
export function cleanList(v: unknown): Followed {
  const { t, i } = (v && typeof v === "object" ? v : {}) as { t?: unknown; i?: unknown };
  const strings = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : []).slice(0, FOLLOW_MAX);
  const term = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return { t: [...new Set(strings(t).map(term).filter((x) => x.length <= 80 && toks(x).length))], i: [...new Set(strings(i).filter((x) => ITEM_ID.test(x)))] };
}

/** Adds and drops, and gives the list as it is then. What does not fit under FOLLOW_MAX of a kind is left out: the first of `add` go in first. */
export async function changeList(db: AccountsDb, user: string, add: Followed, drop: Followed, now = Date.now()): Promise<Followed> {
  const stmts = (["t", "i"] as const).flatMap((kind) => [
    ...drop[kind].map((key) => db.prepare("DELETE FROM follows WHERE user_id = ? AND kind = ? AND key = ?").bind(user, kind, key)),
    // counted in the same statement, so two devices at once cannot pass the limit. A list comes newest first and keeps that order
    ...add[kind].map((key, n) => db.prepare(`INSERT INTO follows (user_id, kind, key, at) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT count(*) FROM follows WHERE user_id = ?1 AND kind = ?2) < ${FOLLOW_MAX}
      ON CONFLICT (user_id, kind, key) DO NOTHING`).bind(user, kind, key, now - n)),
  ]);
  if (stmts.length) await db.batch(stmts as unknown as D1PreparedStatement[]);
  return listOf(db, user);
}

/** The terms people follow, each once, the most followed first. Not those of a banned account. */
export const FOLLOWED_SQL = `SELECT f.key AS term FROM follows f JOIN user u ON u.id = f.user_id WHERE f.kind = 't' AND coalesce(u.banned, 0) = 0 GROUP BY f.key ORDER BY count(*) DESC, f.key`;

/** The extensions people follow, for the scan to read every day: each once, the most followed first. Not those of a banned account. */
export const FOLLOWED_ITEMS_SQL = `SELECT f.key AS item FROM follows f JOIN user u ON u.id = f.user_id WHERE f.kind = 'i' AND coalesce(u.banned, 0) = 0 GROUP BY f.key ORDER BY count(*) DESC, f.key LIMIT ${SCAN.maxFollowedItems}`;

/**
 * The followed terms today's scan checks besides its own: at most `cap`. When there are more they take turns, the ones never read
 * and then the ones read longest ago first. One spelling of a term is enough ("gpt-6.1", "gpt 6.1"), and a term the instant
 * check would not take is left out.
 */
export function followedTerms(followed: string[], own: string[], idx: TermIndex, day: string, cap: number): string[] {
  const same = (t: string) => toks(t).join(" "), had = new Set(own.map(same)), last = new Map<string, string>();
  // a reading of today is of a scan that is being run again
  for (const [t, days] of Object.entries(idx)) for (const d of Object.keys(days)) if (d < day && d > (last.get(same(t)) ?? "")) last.set(same(t), d);
  const terms = followed.filter((t) => {
    if (had.has(same(t))) return false;
    try { cleanTerm(t); } catch (e) { if (e instanceof CheckError) return false; throw e; }
    had.add(same(t));
    return true;
  });
  return terms.sort((a, b) => (last.get(same(a)) ?? "").localeCompare(last.get(same(b)) ?? "")).slice(0, cap);
}
