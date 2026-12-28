/**
 * Credits: bought once, in packs, and spent on their own when somebody has used up a day's uses of a feature (index.ts). They work
 * for every feature alike, with Pro and without it, and what one use takes is set at /app/admin/pro.
 *
 * What is left of an order is not stored: it is its credits less what was taken from it (credit_spends). A use is one
 * statement that takes all it costs or nothing, so many requests at once cannot take more than there is. The order that ends
 * first is used first. How they are paid is in pro.ts, which sells everything that goes through Stripe.
 */
import type { AccountsDb } from "./auth";
import { CREDITS } from "./config";
import type { AdminCreditOrder, CreditOrder, Feature, ProCurrency, ProState } from "./me";
import { dayOf, together } from "./rules";
import { random } from "./tokens";

const DAY = 86400_000;
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const REST = "o.credits - coalesce((SELECT sum(s.credits) FROM credit_spends s WHERE s.lot = o.id), 0)";

/** A use that credits may have paid for. use: its number, to take it back by. sure false: the database did not say whether they were taken. */
export interface PaidUse { use: string; sure: boolean }
/**
 * Counts one use for somebody (feature_uses, `most` a day at most, null: no end) and takes `cost` credits for it: both or neither. null: there are not enough. "most": that many are counted already.
 * When the answer of the database is lost they may be taken all the same, so it is asked. If it does not say that either, the caller takes the use back (takeBack).
 */
export async function takeCredits(db: AccountsDb, user: string, feature: Feature, cost: number, most: number | null = null, now = Date.now()): Promise<PaidUse | "most" | null> {
  const use = random(20), day = dayOf(now);
  const take = db.prepare(`INSERT INTO credit_spends (use, lot, user_id, at, feature, credits)
    SELECT ?1, id, ?2, ?3, ?4, min(rest, ?5 - (upto - rest)) FROM (
      SELECT id, rest, sum(rest) OVER (ORDER BY ends, id) AS upto, sum(rest) OVER () AS total FROM (
        SELECT o.id, o.ends, ${REST} AS rest FROM credit_orders o WHERE o.user_id = ?2 AND o.state = 'paid' AND o.ends > ?3) WHERE rest > 0)
    WHERE total >= ?5 AND upto - rest < ?5 AND (?7 IS NULL OR coalesce((SELECT n FROM feature_uses WHERE user_id = ?2 AND day = ?6 AND feature = ?4), 0) < ?7) RETURNING use`).bind(use, user, now, feature, cost, day, most);
  const count = db.prepare(`INSERT INTO feature_uses (user_id, day, feature, n, paid) SELECT ?1, ?2, ?3, 1, 1 WHERE EXISTS (SELECT 1 FROM credit_spends WHERE use = ?4)
    ON CONFLICT (user_id, day, feature) DO UPDATE SET n = n + 1, paid = paid + 1`).bind(user, day, feature, use);
  try {
    if ((await together(db, [take, count]))[0]!.length) return { use, sure: true };
  } catch (e) {
    console.error("credits:", e);
    const [had] = await all(db, "SELECT 1 FROM credit_spends WHERE use = ? LIMIT 1", use).catch(() => []);
    return { use, sure: !!had };
  }
  if (most === null) return null;
  const [r] = await all<{ n: number }>(db, "SELECT n FROM feature_uses WHERE user_id = ? AND day = ? AND feature = ?", user, day, feature);
  return r && r.n >= most ? "most" : null;
}
/** There was an answer, but none that is worth them: they come back and the use stays counted. */
export const giveBack = (db: AccountsDb, use: string) => again(() => all(db, "DELETE FROM credit_spends WHERE use = ?", use));
/** There was no answer: neither the use nor its credits count. As often as it is run it comes to the same, also when nothing was taken. at: when it was taken. */
export const takeBack = (db: AccountsDb, use: string, user: string, feature: Feature, at: number) => again(() => together(db, [
  db.prepare("UPDATE feature_uses SET n = n - 1, paid = paid - 1 WHERE user_id = ? AND day = ? AND feature = ? AND paid > 0 AND EXISTS (SELECT 1 FROM credit_spends WHERE use = ?)").bind(user, dayOf(at), feature, use),
  db.prepare("DELETE FROM credit_spends WHERE use = ?").bind(use),
]));
/** Credits somebody paid for must not stay taken because the database was busy: it is tried a few times. */
async function again<T>(run: () => Promise<T>): Promise<T> {
  for (const wait of CREDITS.backMs) {
    try { return await run(); } catch (e) { console.error("credits back:", e); }
    await new Promise((r) => setTimeout(r, wait));
  }
  return run();
}

/** How many somebody has, and how many of them are gone first and when. */
export async function creditsLeft(db: AccountsDb, user: string, now = Date.now()): Promise<{ left: number; next: number; ends: number | null }> {
  const rows = (await all<{ rest: number; ends: number }>(db, `SELECT ${REST} AS rest, o.ends FROM credit_orders o WHERE o.user_id = ? AND o.state = 'paid' AND o.ends > ? ORDER BY o.ends, o.id`, user, now)).filter((r) => r.rest > 0);
  return { left: rows.reduce((n, r) => n + r.rest, 0), next: rows[0]?.rest ?? 0, ends: rows[0]?.ends ?? null };
}

export async function creditOrders(db: AccountsDb, user: string, now: number): Promise<CreditOrder[]> {
  const rows = await all<Omit<CreditOrder, "back">>(db, `SELECT o.id, o.credits, ${REST} AS "left", o.price, o.currency, o.paid, o.ends, o.state FROM credit_orders o WHERE o.user_id = ? AND o.paid IS NOT NULL ORDER BY o.paid DESC, o.id LIMIT 50`, user);
  return rows.map((r) => {
    const by = r.paid + CREDITS.refundDays * DAY;
    return { ...r, price: r.price / 100, back: r.state === "paid" && r.left === r.credits && by > now ? by : null };
  });
}

export interface PaidCredits { user: string | null; credits: number; price: number; currency: ProCurrency; /** false: it was known already, or another amount was paid */ fresh: boolean }
/** Marks an order as paid, once. null: it is no order of credits. */
export async function creditsPaid(db: AccountsDb, id: string, session: string, payment: string | null, amount: number | null, currency: string | null, now: number): Promise<PaidCredits | null> {
  const [o] = await all<{ user: string | null; credits: number; price: number; currency: ProCurrency }>(db, 'SELECT user_id AS "user", credits, price, currency FROM credit_orders WHERE id = ?', id);
  if (!o) return null;
  if (amount !== o.price || currency !== o.currency) {
    console.error("credits: an order paid with another amount:", id, amount, currency);
    return { ...o, fresh: false };
  }
  // they are issued now, and the law counts from here (CREDITS.mostDays)
  const got = await all(db, "UPDATE credit_orders SET state = 'paid', paid = ?1, ends = ?1 + days * ?2, payment = ?3, session = ?4 WHERE id = ?5 AND state IN ('open', 'lapsed') RETURNING id", now, DAY, payment, session, id);
  return { ...o, fresh: got.length > 0 };
}

/** Somebody wants the money back: they stop counting at once, in the same statement that sees that none was spent. */
export const askBack = async (db: AccountsDb, user: string, id: string, now: number) =>
  (await all<{ credits: number; price: number; currency: ProCurrency }>(db, `UPDATE credit_orders SET state = 'asked', asked = ? WHERE id = ? AND user_id = ? AND state = 'paid' AND paid > ?
    AND NOT EXISTS (SELECT 1 FROM credit_spends s WHERE s.lot = credit_orders.id) RETURNING credits, price, currency`, now, id, user, now - CREDITS.refundDays * DAY))[0] ?? null;

/** All of a payment went back: whatever is left of it no longer counts. */
export const creditsRefunded = async (db: AccountsDb, payment: string) => (await all(db, "UPDATE credit_orders SET state = 'refunded' WHERE payment = ? AND state IN ('paid', 'asked') RETURNING id", payment)).length > 0;
export const countCreditsBack = async (db: AccountsDb) => (await all<{ n: number }>(db, "SELECT count(*) AS n FROM credit_orders WHERE state = 'asked'"))[0].n;

/** The administrator's list. */
export async function adminCredits(db: AccountsDb, at: string): Promise<AdminCreditOrder[]> {
  const rows = await all<Omit<AdminCreditOrder, "stripe"> & { payment: string | null; state: ProState }>(db, `SELECT o.id, u.email, o.credits, ${REST} AS "left", o.price, o.currency, o.paid, o.ends, o.state, o.payment FROM credit_orders o LEFT JOIN user u ON u.id = o.user_id WHERE o.paid IS NOT NULL ORDER BY o.state <> 'asked', o.paid DESC, o.id LIMIT 100`);
  return rows.map(({ payment, ...r }) => ({ ...r, price: r.price / 100, stripe: payment && `${at}payments/${payment}` }));
}

/** The account is gone. Who paid what stays for the books, without whose it was; what it was spent on goes. */
export async function forgetCredits(db: AccountsDb, user: string) {
  await all(db, "DELETE FROM credit_orders WHERE user_id = ? AND paid IS NULL AND state = 'lapsed'", user);
  await all(db, "DELETE FROM credit_spends WHERE user_id = ?", user);
  await all(db, "UPDATE credit_orders SET user_id = NULL WHERE user_id = ?", user);
}
/** Once a day: what credits were spent on is deleted some time after they are gone. */
export const sweepCredits = (db: AccountsDb, now: number) => all(db, "DELETE FROM credit_spends WHERE lot IN (SELECT id FROM credit_orders WHERE ends < ?)", now - CREDITS.keepDays * DAY);
