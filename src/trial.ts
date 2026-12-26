/**
 * The free trial: for its first days an account has the daily limits of Pro (rules.ts, asPro), and after them those of a free account.
 * Nothing is paid and nothing renews. Sponsors stay, since those are hidden for whoever pays.
 *
 * Whether new accounts get one and for how many days is set at /app/admin/free, kept in the accounts database (settings, key "trial").
 * Each account keeps its own first and last moment, so a change there never cuts short what somebody was given. Accounts from before
 * get one only when an administrator says so, all at once there or one by one at /app/admin/users.
 */
import type { AccountsDb, AuthEnv } from "./auth";
import { LIMITS, TRIAL } from "./config";
import { mailboxOf } from "./mailbox";
import type { AdminFree, TrialSet } from "./me";
import { sha256 } from "./tokens";

const DAY = 86400_000;
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

interface Kept { set: TrialSet; at: number | null; read: number }
const kept = new WeakMap<AccountsDb, Kept>();

/** The settings as they are now; when the database does not answer, the last ones read, or none is given. */
export async function trialSetOf(env: Partial<AuthEnv>, now = Date.now(), fresh = false): Promise<Kept> {
  const none = { set: { ...TRIAL.first, on: false }, at: null, read: 0 }, db = env.ACCOUNTS;
  if (!db) return none;
  const had = kept.get(db);
  if (had && !fresh && now - had.read < LIMITS.cacheMs) return had;
  try {
    const [row] = await all<{ value: string; at: number }>(db, "SELECT value, at FROM settings WHERE key = 'trial'");
    const k: Kept = { set: row ? { ...TRIAL.first, ...(JSON.parse(row.value) as TrialSet) } : TRIAL.first, at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("trial:", e);
    return had ?? none;
  }
}
/** How many days a new account gets, for the pages that say so. null: none. While uses are only counted there is nothing to try. */
export const trialDays = async (env: Partial<AuthEnv>, inForce: boolean): Promise<number | null> => { const { set } = await trialSetOf(env); return inForce && set.on ? set.days : null; };

const isDays = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= TRIAL.most;
const DAYS_WRONG = `Give a whole number of days from 1 to ${TRIAL.most}.`;
export function readTrialSet(v: unknown): TrialSet | string {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (typeof r.on !== "boolean") return "These settings are not complete.";
  return isDays(r.days) ? { on: r.on, days: r.days } : DAYS_WRONG;
}

// ---------------------------------------------------------------- until when

/** What a Worker remembers for a few seconds, so that not every request for data asks again. */
const CACHE_SIZE = 2000, ends = new WeakMap<AccountsDb, Map<string, { until: number; read: number }>>();

/** Until when somebody has the trial, or null. Trouble with it must not stop an answer: they are then treated like anybody with a free account. */
export async function trialUntil(db: AccountsDb, user: string, now = Date.now(), cached = false): Promise<number | null> {
  const known = ends.get(db) ?? new Map<string, { until: number; read: number }>();
  let k = known.get(user);
  if (!k || !cached || now - k.read >= LIMITS.cacheMs) {
    try {
      const [u] = await all<{ trial: number | null }>(db, "SELECT trial FROM user WHERE id = ?", user);
      if (known.size >= CACHE_SIZE) known.clear();
      ends.set(db, known.set(user, (k = { until: u?.trial ?? 0, read: now })));
    } catch (e) { console.error("trial:", e); }
  }
  return k && k.until > now ? k.until : null;
}

// ---------------------------------------------------------------- an account begins and ends

const print = (secret: string, email: string) => sha256(`${secret}:trial:${mailboxOf(email)}`);

/** For a new account: its trial, or the one this mailbox had before. Trouble with it must not keep anybody from logging in. */
export async function startTrial(env: AuthEnv, user: { id: string; email: string }, now = Date.now()) {
  const db = env.ACCOUNTS!;
  try {
    const [was] = await all<{ trial_from: number; trial: number }>(db, "SELECT trial_from, trial FROM trial_left WHERE mailbox = ?", await print(env.AUTH_SECRET!, user.email));
    const { set } = await trialSetOf(env, now, true);
    if (was) await all(db, "UPDATE user SET trial_from = ?, trial = ? WHERE id = ?", was.trial_from, was.trial, user.id);
    else if (set.on) await all(db, "UPDATE user SET trial_from = ?, trial = ? WHERE id = ?", now, now + set.days * DAY, user.id);
  } catch (e) { console.error("trial:", e); }
}

/** Before an account is deleted: when it had its trial stays for a while. */
export async function leaveTrial(env: AuthEnv, user: { id: string; email: string }, now = Date.now()) {
  await all(env.ACCOUNTS!, `INSERT INTO trial_left (mailbox, trial_from, trial, at) SELECT ?, trial_from, trial, ? FROM user WHERE id = ? AND trial IS NOT NULL
    ON CONFLICT (mailbox) DO UPDATE SET trial_from = excluded.trial_from, trial = excluded.trial, at = excluded.at`, await print(env.AUTH_SECRET!, user.email), now, user.id);
}
/** Once a day (the cron trigger). */
export const sweepTrials = (db: AccountsDb, now = Date.now()) => all(db, "DELETE FROM trial_left WHERE at < ?", now - TRIAL.keepDays * DAY).then(() => {});

// ---------------------------------------------------------------- the admin pages

/** Accounts that never had a trial. An administrator has no limits, and somebody banned gets nothing. */
const WITHOUT = "trial IS NULL AND coalesce(role, '') <> 'admin' AND coalesce(banned, 0) = 0";

/** GET /api/admin/free */
export async function adminFree(env: AuthEnv, now = Date.now()): Promise<AdminFree> {
  const db = env.ACCOUNTS!, [{ set, at }, [n]] = await Promise.all([
    trialSetOf(env, now, true),
    all<{ running: number; over: number; without: number }>(db, `SELECT coalesce(sum(trial > ?1), 0) AS running, coalesce(sum(trial <= ?1), 0) AS over, coalesce(sum(${WITHOUT}), 0) AS without FROM user`, now),
  ]);
  return { set, at, first: TRIAL.first, most: TRIAL.most, ...n, seconds: LIMITS.cacheMs / 1000 };
}

export async function saveTrialSet(env: AuthEnv, admin: string, set: TrialSet, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('trial', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(JSON.stringify(set), now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'trial', ?)").bind(now, admin, set.on ? `${set.days} days` : "off"),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { set, at: now, read: now });
}

/** Everybody who never had a trial gets one from now on. Gives what is wrong, or null. */
export async function giveAll(env: AuthEnv, admin: string, days: unknown, now = Date.now()): Promise<string | null> {
  if (!isDays(days)) return DAYS_WRONG;
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare(`UPDATE user SET trial_from = ?, trial = ? WHERE ${WITHOUT}`).bind(now, now + days * DAY),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'trial-all', ?)").bind(now, admin, `${days} days`),
  ] as unknown as D1PreparedStatement[]);
  ends.delete(db);
  return null;
}

/** One person's trial: `days` from now, or 0 to end it. Gives what is written down in admin_log, or what is wrong. */
export async function setTrial(env: AuthEnv, user: string, days: unknown, now = Date.now()): Promise<{ log: string } | string> {
  const db = env.ACCOUNTS!;
  if (days !== 0 && !isDays(days)) return DAYS_WRONG;
  if (days === 0) await all(db, "UPDATE user SET trial = ?1 WHERE id = ?2 AND trial > ?1", now, user);
  // one that is added to begins where it began: those days were free too (rules.ts, pastFree)
  else await all(db, "UPDATE user SET trial_from = CASE WHEN trial > ?1 THEN trial_from ELSE ?1 END, trial = ?2 WHERE id = ?3", now, now + (days as number) * DAY, user);
  ends.get(db)?.delete(user);
  return { log: `user-trial:${days}` };
}
