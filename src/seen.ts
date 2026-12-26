/**
 * How many different terms one person is shown in a day. The lists give a page at a time (termlist.ts), and without an end to the pages
 * a script would put the whole list together again. A term counts once a day, so going back takes nothing more of them.
 * What is kept is fingerprints, and only until the day is over: the terms themselves are not written down.
 */
import type { Caller } from "./account";
import type { AccountsDb, AuthEnv } from "./auth";
import type { Rules } from "./me";
import { visitor } from "./limit";
import { asPro, capsOf, dayOf, network, nextDay, unlimited, type RowsOver } from "./rules";
import { sha256 } from "./tokens";

const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

const mark = async (secret: string, who: string, day: string) => (await sha256(`${secret}:terms:${day}:${who}`)).slice(0, 32);

/** True: the terms may go out. They do while fewer than `limit` were shown before, so nobody loses half a page, and when each was shown today already. */
async function show(db: AccountsDb, secret: string, who: string, day: string, terms: string[], limit: number): Promise<boolean> {
  const by = await mark(secret, who, day);
  const marks = JSON.stringify(await Promise.all(terms.map(async (t) => parseInt((await sha256(`${secret}:${by}:${t}`)).slice(0, 12), 16))));
  await all(db, `INSERT OR IGNORE INTO seen_terms (who, day, term) SELECT ?1, ?2, value FROM json_each(?3)
    WHERE (SELECT count(*) FROM seen_terms WHERE who = ?1 AND day = ?2) < ?4`, by, day, marks, limit);
  const [{ n }] = await all<{ n: number }>(db, "SELECT count(*) AS n FROM json_each(?3) j WHERE NOT EXISTS (SELECT 1 FROM seen_terms s WHERE s.who = ?1 AND s.day = ?2 AND s.term = j.value)", by, day, marks);
  return n === 0;
}

/**
 * Counts the terms of an answer that is ready to go out. Gives what is used up already, or null: it may go. Free accounts count together by their
 * connection too, unless it is not the person's own (`shared`) or credits were taken for it (`paid`): then what Pro gives holds. A count that cannot be written stops nobody.
 */
export async function takeTerms(req: Request, env: AuthEnv, rules: Rules, c: Caller | null, terms: string[], shared: boolean, now = Date.now(), paid = false): Promise<RowsOver | null> {
  if (!terms.length || !rules.on || unlimited(c)) return null;
  const db = env.ACCOUNTS!, secret = env.AUTH_SECRET!, caps = capsOf(rules).terms, pro = asPro(c) || paid, own = caps[!c ? "visitor" : pro ? "pro" : "member"], day = dayOf(now), net = `net:${network(visitor(req))}`;
  try {
    if (!(await show(db, secret, c ? c.person.id : net, day, terms, own))) return { limit: own, resets: nextDay(now), terms: true };
    if (c && !c.pro && !paid && !shared && !(await show(db, secret, `free:${net}`, day, terms, caps.network))) return { limit: caps.network, resets: nextDay(now), terms: true };
  } catch (e) {
    console.error("count:", e);
  }
  return null;
}

/** An administrator sets one person's day back to its start. */
export const clearSeen = async (env: AuthEnv, user: string, now = Date.now()) => all(env.ACCOUNTS!, "DELETE FROM seen_terms WHERE who = ? AND day = ?", await mark(env.AUTH_SECRET!, user, dayOf(now)), dayOf(now)).then(() => {});

/** Every day: the fingerprints of the days before go. */
export const sweepSeen = (db: AccountsDb, now = Date.now()) => all(db, "DELETE FROM seen_terms WHERE day < ?", dayOf(now)).then(() => {});
