/**
 * How many different terms one person is shown in a day. The lists give a page at a time (termlist.ts), and without an end to the pages
 * a script would put the whole list together again. A term counts once a day, so going back takes nothing more of them.
 * What is kept is fingerprints, and only until the day is over: the terms themselves are not written down.
 */
import type { Caller } from "./account";
import type { AccountsDb, AuthEnv } from "./auth";
import type { Rules } from "./me";
import { network, visitor } from "./limit";
import { asPro, capsOf, dayOf, nextDay, together, unlimited, type Counting, type RowsOver } from "./rules";
import { sha256 } from "./tokens";

const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

const mark = async (secret: string, who: string, day: string) => (await sha256(`${secret}:terms:${day}:${who}`)).slice(0, 32);

/** In SQL: every one of the fingerprints in `marks` was shown to `who` today (?2). */
const SHOWN = (who: string, marks: string) => `NOT EXISTS (SELECT 1 FROM json_each(${marks}) j WHERE NOT EXISTS (SELECT 1 FROM seen_terms s WHERE s.who = ${who} AND s.day = ?2 AND s.term = j.value))`;
interface Reader { by: string; marks: string; limit: number }
const reader = async (secret: string, who: string, day: string, terms: string[], limit: number): Promise<Reader> => {
  const by = await mark(secret, who, day);
  return { by, limit, marks: JSON.stringify(await Promise.all(terms.map(async (t) => parseInt((await sha256(`${secret}:${by}:${t}`)).slice(0, 12), 16)))) };
};

/**
 * Writes down what each reader is shown, and gives the first who may not be shown it. A reader may while fewer than `limit` were shown before, so nobody loses
 * half a page, and when each was shown today already. After one who may not nothing is written for the next. All of it is one trip to the database.
 */
async function show(db: AccountsDb, day: string, readers: [Reader, Reader?]): Promise<Reader | null> {
  const both = readers.filter((r) => !!r), list: Counting[] = both.map((r, i) => {
    const before = both[i - 1], sql = `INSERT OR IGNORE INTO seen_terms (who, day, term) SELECT ?1, ?2, value FROM json_each(?3)
      WHERE (SELECT count(*) FROM seen_terms WHERE who = ?1 AND day = ?2) < ?4${before ? ` AND ${SHOWN("?5", "?6")}` : ""}`;
    return db.prepare(sql).bind(r.by, day, r.marks, r.limit, ...(before ? [before.by, before.marks] : []));
  });
  const [one, two] = readers;
  list.push(db.prepare(`SELECT ${SHOWN("?1", "?3")} AS ok0${two ? `, ${SHOWN("?4", "?5")} AS ok1` : ""}`).bind(one.by, day, one.marks, ...(two ? [two.by, two.marks] : [])));
  const said = (await together(db, list)).at(-1)![0] as Record<string, number>;
  return both.find((_, i) => !said[`ok${i}`]) ?? null;
}

/**
 * Counts the terms of an answer that is ready to go out. Gives what is used up already, or null: it may go. Accounts nobody pays for count together by their
 * connection too, unless it is not the person's own (`shared`) or credits were taken for it (`paid`): then what Pro gives holds. A count that cannot be written stops nobody.
 */
export async function takeTerms(req: Request, env: AuthEnv, rules: Rules, c: Caller | null, terms: string[], shared: boolean, now = Date.now(), paid = false): Promise<RowsOver | null> {
  if (!terms.length || !rules.on || unlimited(c)) return null;
  const db = env.ACCOUNTS!, secret = env.AUTH_SECRET!, caps = capsOf(rules).terms, pro = asPro(c) || paid, own = caps[pro ? "pro" : "visitor"], day = dayOf(now), net = `net:${network(visitor(req))}`;
  try {
    const over = await show(db, day, [await reader(secret, c ? c.person.id : net, day, terms, own), c && !c.pro && !paid && !shared ? await reader(secret, `free:${net}`, day, terms, caps.network) : undefined]);
    if (over) return { limit: over.limit, resets: nextDay(now), terms: true };
  } catch (e) {
    console.error("count:", e);
  }
  return null;
}

/** An administrator sets one person's day back to its start. */
export const clearSeen = async (env: AuthEnv, user: string, now = Date.now()) => all(env.ACCOUNTS!, "DELETE FROM seen_terms WHERE who = ? AND day = ?", await mark(env.AUTH_SECRET!, user, dayOf(now)), dayOf(now)).then(() => {});

/** Every day: the fingerprints of the days before go. */
export const sweepSeen = (db: AccountsDb, now = Date.now()) => all(db, "DELETE FROM seen_terms WHERE day < ?", dayOf(now)).then(() => {});
