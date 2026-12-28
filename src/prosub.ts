/**
 * Pro as a subscription: by card, in US dollars, by the month or the year, until it is cancelled. Stripe's Managed Payments
 * sells it (Link is the seller on the receipt), sees to the taxes, and does not sell to buyers in China: for them there is
 * the payment in yuan (pro.ts).
 *
 * What Stripe says about a subscription is the truth. Whenever it tells us that something changed, the subscription is read
 * from it again and written down here (apply), so messages that come late, twice or in another order do no harm.
 */
import type { Caller } from "./account";
import type { AccountsDb } from "./auth";
import { APP, PRO } from "./config";
import { HOME } from "./home";
import type { AdminProSub, ProSub, ProSubPlan, ProSubState } from "./me";
import { ProError, stripe, StripeError, type ProEnv } from "./stripe";
import { dayOf } from "./rules";
import { random } from "./tokens";
import type { Note } from "./watch";

const DAY = 86400_000, HOUR = 3600_000;
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const isPlan = (v: unknown): v is ProSubPlan => v === "month" || v === "year";
const note = (title: string, text: string): Note => ({ title, text, action: { label: "Open Pro", href: `${HOME}${APP}/admin/pro` } });
const priceOf = (r: { price: number; plan: ProSubPlan }) => `$${r.price / 100} a ${r.plan}`;

interface Row { id: string; user_id: string | null; plan: ProSubPlan; price: number; state: ProSubState; sub: string | null; until: number | null; renews: number; paid: number | null }
/** The parts of Stripe's Subscription that are read here. */
export interface Subscription {
  id: string; status: string; customer: string | { id: string } | null; metadata: { order?: string } | null;
  cancel_at_period_end: boolean; cancel_at: number | null; ended_at: number | null;
  items: { data: { current_period_start: number; current_period_end: number }[] };
}
interface Session { id: string; url: string | null; status: string | null; subscription: string | { id: string } | null }

/** Until when each of somebody's subscriptions gives Pro, for letting them in: one that renews has a day more, since the next payment takes a while. */
export const subEnds = (rows: SubRow[]): { plan: ProSubPlan; ends: number }[] => rows.map((r) => ({ plan: r.plan, ends: r.until + (r.state === "active" && r.renews ? DAY : 0) }));
export interface SubRow { plan: ProSubPlan; until: number; state: ProSubState; renews: number }
/** Those subscriptions as one column of a query about `user`, an expression in SQL. */
export const subsColumn = (user: string) => `(SELECT json_group_array(json_object('plan', plan, 'until', until, 'state', state, 'renews', renews)) FROM pro_subs WHERE user_id = ${user} AND state IN ('active', 'late', 'ended') AND until IS NOT NULL)`;
/** People whose subscription runs now. */
export const subscribers = async (db: AccountsDb, now: number) => (await all<{ user_id: string }>(db, "SELECT DISTINCT user_id FROM pro_subs WHERE user_id IS NOT NULL AND state IN ('active', 'late', 'ended') AND until > ?", now)).map((r) => r.user_id);
const goingOn = async (db: AccountsDb, user: string) => (await all<{ id: string }>(db, "SELECT id FROM pro_subs WHERE user_id = ? AND state IN ('active', 'late') AND renews = 1", user)).length > 0;

/** Writes down what Stripe says about a subscription of ours. Any number of times it comes to the same. */
async function apply(env: ProEnv, s: Subscription, now: number): Promise<{ user: string | null; note: Note | null } | null> {
  const db = env.ACCOUNTS!, order = s.metadata?.order;
  const [r] = order ? await all<Row>(db, "SELECT id, user_id, plan, price, state, sub, until, renews, paid FROM pro_subs WHERE id = ?", order) : [];
  // something else that is sold through the same Stripe account, or one whose money goes back already
  if (!r || (r.sub && r.sub !== s.id) || r.state === "asked" || r.state === "refunded") return null;
  const item = s.items.data[0], ends = Math.min(item ? item.current_period_end : Infinity, s.cancel_at ?? Infinity) * 1000;
  let state: ProSubState, until = r.until, renews = !s.cancel_at_period_end && !s.cancel_at;
  if (s.status === "active" || s.status === "trialing") {
    if (!Number.isFinite(ends)) throw new Error(`Stripe gave no end for ${s.id}`);
    state = "active"; until = ends;
  } else if (s.status === "past_due") {
    // the period that was not paid has begun: a few days to put it right
    state = "late"; until = Math.min(ends, (item?.current_period_start ?? now / 1000) * 1000 + PRO.lateDays * DAY);
  } else if (s.status === "canceled" || s.status === "unpaid" || s.status === "incomplete_expired") {
    state = r.paid ? "ended" : "lapsed"; renews = false; until = r.until && Math.min(r.until, (s.ended_at ?? now / 1000) * 1000);
  } else return null; // not paid yet
  const first = state === "active" && !r.paid;
  const customer = typeof s.customer === "string" ? s.customer : s.customer?.id ?? null;
  const [got] = await all(db, `UPDATE pro_subs SET state = ?, sub = ?, customer = ?, until = ?, renews = ?, paid = coalesce(paid, ?) WHERE id = ? AND state NOT IN ('asked', 'refunded')${first ? " AND paid IS NULL" : ""} RETURNING id`,
    state, s.id, customer, until, renews ? 1 : 0, state === "active" ? now : null, r.id);
  return { user: r.user_id, note: !got || !first ? null : r.user_id ? note("Somebody subscribed to Pro", `${priceOf(r)}.`) : note("A subscription to Pro was paid for an account that is gone", "Cancel it in Stripe and send the money back.") };
}

/** Reads a subscription from Stripe and writes down how it is. */
const follow = async (env: ProEnv, id: string, now: number) => apply(env, await stripe<Subscription>(env, `subscriptions/${id}`), now);
const idOf = (x: string | { id: string } | null) => (typeof x === "string" ? x : x?.id ?? null);

/** A message about a subscription, or a checkout that began one. null: it is about something else. */
export async function subHeard(env: ProEnv, type: string, o: unknown, now: number) {
  if (type === "customer.subscription.updated" || type === "customer.subscription.deleted") {
    const s = o as Subscription;
    return s.metadata?.order ? follow(env, s.id, now) : null;
  }
  const s = o as Session & { client_reference_id: string | null }, sub = idOf(s.subscription ?? null);
  if (!sub || !s.client_reference_id) return null;
  return (await all(env.ACCOUNTS!, "SELECT 1 FROM pro_subs WHERE id = ?", s.client_reference_id)).length ? follow(env, sub, now) : null;
}

/** All of a payment went back to a customer. */
export async function subRefunded(db: AccountsDb, customer: string): Promise<Note | null> {
  if ((await all(db, "UPDATE pro_subs SET state = 'refunded' WHERE customer = ? AND state = 'asked' RETURNING id", customer)).length) return null;
  const [r] = await all<Row>(db, "SELECT price, plan FROM pro_subs WHERE customer = ? AND state IN ('active', 'late')", customer);
  return r ? note("Money for a subscription to Pro was sent back", `${priceOf(r)}. The subscription still runs: cancel it in Stripe if it should not.`) : null;
}

// ---------------------------------------------------------------- the account page

export const USED = "It was used past the limit for money back, so it cannot be sent back.";

/** `past`: the last day Pro was used past the limit for money back (rules.ts). */
export async function subsOf(db: AccountsDb, user: string, now: number, past: string | null = null): Promise<ProSub[]> {
  const rows = await all<Row & { paid: number }>(db, "SELECT id, plan, price, state, until, renews, paid FROM pro_subs WHERE user_id = ? AND paid IS NOT NULL ORDER BY paid DESC, id LIMIT 20", user);
  return rows.map((r) => {
    const back = r.paid + PRO.refundDays * DAY, runs = r.state === "active" || r.state === "late";
    const soon = r.state === "active" && back > now, used = soon && past !== null && past >= dayOf(r.paid);
    return { id: r.id, plan: r.plan, price: r.price / 100, paid: r.paid, until: r.until, state: r.state, renews: !!r.renews && runs, back: soon && !used ? back : null, used };
  });
}

/** Sends somebody to Stripe to subscribe. `has`: until when they have Pro already. */
export async function subscribe(env: ProEnv, origin: string, c: Caller, prices: Record<ProSubPlan, number>, b: Record<string, unknown>, has: number, now: number): Promise<{ url: string }> {
  const db = env.ACCOUNTS!, user = c.person.id, plan = b.plan, zh = b.lang === "zh";
  if (!isPlan(plan)) throw new ProError(400, "Choose a month or a year.");
  await notSubscribed(db, user);
  // it would be paid twice for the same days
  if (has > now + 2 * DAY) throw new ProError(409, "You still have days of Pro. Subscribe when they end.");
  const [n] = await all<{ n: number }>(db, "SELECT count(*) AS n FROM pro_subs WHERE user_id = ? AND at > ?", user, now - DAY);
  if (n.n >= PRO.perDay) throw new ProError(429, "Too many orders today. Try again tomorrow.");
  const id = random(20), price = prices[plan] * 100, back = `${origin}${APP}/account`;
  // a key that may not read subscriptions would take the money and never hear of it: whoever tries it first finds out before paying
  if (c.person.role === "admin") await stripe(env, "subscriptions?limit=1");
  await all(db, "INSERT INTO pro_subs (id, user_id, at, plan, price) VALUES (?, ?, ?, ?, ?)", id, user, now, plan, price);
  const s = await stripe<Session>(env, "checkout/sessions", {
    mode: "subscription", "managed_payments[enabled]": "true", client_reference_id: id, customer_email: c.person.email, locale: zh ? "zh" : "en",
    "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": String(price),
    "line_items[0][price_data][recurring][interval]": plan,
    // the price on our page is all there is to pay: a tax is taken out of it, not added
    "line_items[0][price_data][tax_behavior]": "inclusive",
    "line_items[0][price_data][product_data][name]": "Nichedawn Pro", "line_items[0][price_data][product_data][tax_code]": PRO.taxCode,
    "subscription_data[metadata][order]": id,
    expires_at: String(Math.floor(now / 1000) + PRO.payMinutes * 60),
    success_url: `${back}?paid=${id}#pro`, cancel_url: `${back}#pro`,
  }, { once: id });
  if (!s.url) throw new Error("Stripe gave no page to pay on");
  await all(db, "UPDATE pro_subs SET session = ? WHERE id = ?", s.id, id);
  return { url: s.url };
}

/** Whoever has a subscription that goes on needs nothing else. */
export async function notSubscribed(db: AccountsDb, user: string) {
  if (await goingOn(db, user)) throw new ProError(409, "You have a subscription already.");
}

/** Somebody came back from paying, before Stripe's message. */
export async function subCheck(env: ProEnv, user: string, id: string, now: number) {
  const [o] = await all<{ session: string }>(env.ACCOUNTS!, "SELECT session FROM pro_subs WHERE id = ? AND user_id = ? AND state IN ('open', 'lapsed') AND session IS NOT NULL", id, user);
  const sub = o && idOf((await stripe<Session>(env, `checkout/sessions/${o.session}`)).subscription);
  return sub ? follow(env, sub, now) : null;
}

const own = async (db: AccountsDb, user: string, id: string) => (await all<Row>(db, "SELECT id, user_id, plan, price, state, sub, until, renews, paid FROM pro_subs WHERE id = ? AND user_id = ? AND state IN ('active', 'late') AND sub IS NOT NULL", id, user))[0];
const end = (env: ProEnv, sub: string) => stripe<Subscription>(env, `subscriptions/${sub}`, undefined, { method: "DELETE" });

/** No more payments. What is paid runs out; one whose payment failed ends at once. */
export async function cancelSub(env: ProEnv, user: string, id: string, now: number) {
  const r = await own(env.ACCOUNTS!, user, id);
  if (!r || !r.renews) throw new ProError(409, "This subscription does not go on.");
  await apply(env, r.state === "late" ? await end(env, r.sub!) : await stripe<Subscription>(env, `subscriptions/${r.sub}`, { cancel_at_period_end: "true" }), now);
}

/** The money back, in the first days and unless Pro was used (`past`, as in subsOf): it ends at once, and an administrator sends the money. */
export async function subBack(env: ProEnv, user: string, id: string, now: number, past: string | null): Promise<Note> {
  const db = env.ACCOUNTS!, r = await own(db, user, id);
  if (!r || r.state !== "active" || !r.paid || r.paid <= now - PRO.refundDays * DAY) throw new ProError(409, "This can no longer be sent back.");
  if (past !== null && past >= dayOf(r.paid)) throw new ProError(409, USED);
  // written down first: Stripe's message that it has ended must not close it as an ordinary end
  await all(db, "UPDATE pro_subs SET state = 'asked', asked = ?, renews = 0 WHERE id = ?", now, r.id);
  try {
    await end(env, r.sub!);
  } catch (e) {
    await all(db, "UPDATE pro_subs SET state = 'active', asked = NULL, renews = ? WHERE id = ?", r.renews, r.id);
    throw e;
  }
  return note("Somebody wants the money for Pro back", `${priceOf(r)}. The subscription has ended already. Send the money back in Stripe: the order is then marked by itself.`);
}

/** Before an account is deleted: nobody pays for one that is gone. Throws when Stripe could not be told, and the account stays. */
export async function endSubs(env: ProEnv, user: string) {
  for (const r of await all<{ sub: string }>(env.ACCOUNTS!, "SELECT sub FROM pro_subs WHERE user_id = ? AND state IN ('active', 'late') AND sub IS NOT NULL", user)) {
    await end(env, r.sub).catch((e) => { if (!(e instanceof StripeError && e.status === 404)) throw e; });
  }
}
export async function forgetSubs(db: AccountsDb, user: string) {
  await all(db, "DELETE FROM pro_subs WHERE user_id = ? AND state = 'lapsed' AND paid IS NULL", user);
  await all(db, "UPDATE pro_subs SET user_id = NULL, state = CASE WHEN state IN ('active', 'late') THEN 'ended' ELSE state END WHERE user_id = ?", user);
}

// ---------------------------------------------------------------- the admin page and the daily run

/** stripe: where the administrator goes next. The subscription, or, when the money is wanted back, the customer: that page lists the payments, and a payment is where Stripe sends money back. */
export async function adminSubs(db: AccountsDb, at: string): Promise<AdminProSub[]> {
  const rows = await all<Omit<AdminProSub, "stripe"> & { sub: string | null; customer: string | null }>(db, "SELECT s.id, u.email, s.plan, s.price, s.state, s.paid, s.until, s.renews, s.sub, s.customer FROM pro_subs s LEFT JOIN user u ON u.id = s.user_id WHERE s.paid IS NOT NULL ORDER BY s.state <> 'asked', s.paid DESC, s.id LIMIT 100");
  return rows.map(({ sub, customer, ...r }) => ({ ...r, price: r.price / 100, renews: !!r.renews, stripe: r.state === "asked" && customer ? `${at}customers/${customer}` : sub && `${at}subscriptions/${sub}` }));
}
export const countSubsBack = async (db: AccountsDb) => (await all<{ n: number }>(db, "SELECT count(*) AS n FROM pro_subs WHERE state = 'asked'"))[0].n;
/** When Stripe's message about the money did not find its subscription. */
export const subDone = async (db: AccountsDb, id: string) => (await all(db, "UPDATE pro_subs SET state = 'refunded' WHERE id = ? AND state = 'asked' RETURNING id", id)).length > 0;

/** Once a day: subscriptions whose end has passed or whose payment failed are read again, in case a message was lost, and old orders nobody paid are dropped. */
export async function sweepSubs(env: ProEnv, tell: (n: Note | null) => Promise<unknown>, now: number) {
  const db = env.ACCOUNTS!;
  if (env.STRIPE_SECRET_KEY) {
    for (const r of await all<{ sub: string }>(db, "SELECT sub FROM pro_subs WHERE state IN ('active', 'late') AND sub IS NOT NULL AND (state = 'late' OR until < ?) ORDER BY until LIMIT 100", now)) {
      await follow(env, r.sub, now).catch((e) => console.error("pro:", e));
    }
    for (const r of await all<{ id: string; session: string }>(db, "SELECT id, session FROM pro_subs WHERE state = 'open' AND session IS NOT NULL AND at < ? ORDER BY at LIMIT 40", now - 2 * HOUR)) {
      try {
        const s = await stripe<Session>(env, `checkout/sessions/${r.session}`), sub = idOf(s.subscription);
        if (sub) await tell((await follow(env, sub, now))?.note ?? null);
        else if (s.status === "expired") await all(db, "UPDATE pro_subs SET state = 'lapsed' WHERE id = ? AND state = 'open'", r.id);
      } catch (e) { console.error("pro:", e); }
    }
  }
  await all(db, "UPDATE pro_subs SET state = 'lapsed' WHERE state = 'open' AND session IS NULL AND at < ?", now - DAY);
  await all(db, "DELETE FROM pro_subs WHERE state = 'lapsed' AND paid IS NULL AND at < ?", now - PRO.keepOpenDays * DAY);
}
