/**
 * Credits: bought once, in packs, and spent on their own when somebody has used up a day's uses of a feature (index.ts). They work
 * for every feature alike, with a free account and with Pro, and what one use takes is set at /app/admin/pro.
 *
 * What is left of an order is not stored: it is its credits less what was taken from it (credit_spends). A use is one
 * statement that takes all it costs or nothing, so many requests at once cannot take more than there is. The order that ends
 * first is used first. How they are paid is in pro.ts, which sells everything that goes through Stripe.
 */
import type { AccountsDb } from "./auth";
import { CREDITS } from "./config";
import type { AdminCreditOrder, CreditOrder, Feature, ProCurrency, ProState } from "./me";
import { random } from "./tokens";

const DAY = 86400_000;
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const REST = "o.credits - coalesce((SELECT sum(s.credits) FROM credit_spends s WHERE s.lot = o.id), 0)";

/** Takes `cost` credits for one use: its number, to give them back by, or null when there are not enough. */
export async function takeCredits(db: AccountsDb, user: string, feature: Feature, cost: number, now = Date.now()): Promise<string | null> {
  const use = random(20);
  const rows = await all(db, `INSERT INTO credit_spends (use, lot, user_id, at, feature, credits)
    SELECT ?1, id, ?2, ?3, ?4, min(rest, ?5 - (upto - rest)) FROM (
      SELECT id, rest, sum(rest) OVER (ORDER BY ends, id) AS upto, sum(rest) OVER () AS total FROM (
        SELECT o.id, o.ends, ${REST} AS rest FROM credit_orders o WHERE o.user_id = ?2 AND o.state = 'paid' AND o.ends > ?3) WHERE rest > 0)
    WHERE total >= ?5 AND upto - rest < ?5 RETURNING use`, use, user, now, feature, cost);
  return rows.length ? use : null;
}
/** There was no answer, or none that is worth them. */
export const giveBack = (db: AccountsDb, use: string) => all(db, "DELETE FROM credit_spends WHERE use = ?", use);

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
  // they are issued now, and the law counts from here (CREDITS.days)
  const got = await all(db, "UPDATE credit_orders SET state = 'paid', paid = ?, ends = ?, payment = ?, session = ? WHERE id = ? AND state IN ('open', 'lapsed') RETURNING id", now, now + CREDITS.days * DAY, payment, session, id);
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
