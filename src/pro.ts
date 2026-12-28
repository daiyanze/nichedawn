/**
 * Nichedawn Pro: higher daily limits (rules.ts) and no sponsors, for people who pay. There are two ways to it: a subscription
 * in US dollars (prosub.ts), and what is here, in yuan. This one is bought for a day, 30 days or a year, once,
 * with Alipay or WeChat Pay on a page of Stripe's, and does not renew itself: neither of the two can be charged again.
 * Credits (credits.ts) are paid once too, in yuan or by card in US dollars, where Managed Payments sells them like a subscription.
 * What is ticked at /app/admin/pro is sold, each thing by itself; credits need one switch more (CreditPack.on): until it is on only administrators see them.
 * Whoever has a single day starts it by hand within PRO.startDays days, also once they are sold no more, and it then lasts 24 hours.
 *
 * An order is written down before anybody is sent to Stripe. That it was paid we hear in three ways, and each settles it once:
 * Stripe tells us (/api/stripe, signed), the person comes back to the account page, or the daily run asks for what is still open.
 * Until when somebody has Pro is not stored: it follows from their paid orders, one after the other (daysOf).
 *
 * Until the administrator opens one of the ways (ProSale) nobody else can buy it so, and without any the page with the prices is not there.
 */
import type { Caller } from "./account";
import { loginMode, type AccountsDb } from "./auth";
import { APP, CREDITS, DAYS_LEFT_OPEN, plansOf, PRO, sellsCredits } from "./config";
import { adminCredits, askBack, countCreditsBack, creditOrders, creditsLeft, creditsPaid, creditsRefunded, forgetCredits, sweepCredits } from "./credits";
import { FEATURES } from "./features";
import { HOME } from "./home";
import type { AdminPro, AdminProOrder, CreditPack, CreditsLeft, Feature, OverCredits, ProCurrency, ProOffer, ProOrder, ProPage, ProPlan, ProPrices, ProSale, ProSold, ProState, ProSubPlan } from "./me";
import { adminSubs, cancelSub, countSubsBack, forgetSubs, notSubscribed, subBack, subCheck, subDone, subHeard, subRefunded, subscribe, subscribers, subsColumn, subsOf, subEnds, sweepSubs, USED, type SubRow } from "./prosub";
import { dayOf, pastFree } from "./rules";
import { ProError, signedByStripe, stripe, type ProEnv } from "./stripe";
import { hiddenFor } from "./sponsors";
import { random } from "./tokens";
import { send, type Note } from "./watch";

export { ProError, signedByStripe, type ProEnv };

const DAY = 86400_000, HOUR = 3600_000, PAGE = `${HOME}${APP}/admin/pro`;
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isSubPlan = (v: unknown): v is ProSubPlan => v === "month" || v === "year", isPlan = (v: unknown): v is ProPlan => v === "day" || isSubPlan(v);
const inWords = (days: number) => `${days} day${days === 1 ? "" : "s"}`;
const isAdmin = (c: Caller | null) => c?.person.role === "admin";

// ---------------------------------------------------------------- until when

type Paid = { id: string; days: number; paid: number };
/** The orders that count, in SQL. A single day counts from when it was started, as if it had been paid then. */
const BEGUN = "state = 'paid' AND (plan <> 'day' OR started IS NOT NULL)", FROM = "coalesce(started, paid) AS paid";
/** The days each paid order gives: it begins when it was paid, or when the one before it ends. */
export function daysOf(orders: Paid[]): Map<string, { starts: number; ends: number }> {
  const out = new Map<string, { starts: number; ends: number }>();
  let end = 0;
  for (const o of [...orders].sort((a, b) => a.paid - b.paid || (a.id < b.id ? -1 : 1))) {
    const starts = Math.max(end, o.paid);
    end = starts + o.days * DAY;
    out.set(o.id, { starts, ends: end });
  }
  return out;
}

/** What a Worker remembers for a few seconds, so that not every request for data asks again. */
const CACHE_MS = 20_000, CACHE_SIZE = 2000;
type Ends = { plan: ProPlan; ends: number }[];
const kept = new WeakMap<AccountsDb, Map<string, { ends: Ends; read: number }>>();
const forgetKept = (db: AccountsDb, user: string | null) => { if (user) kept.get(db)?.delete(user); };

type Order = Paid & { plan: ProPlan };
/** Until when each paid order reaches. */
const orderEnds = (orders: Order[]): Ends => { const days = daysOf(orders); return orders.map((o) => ({ plan: o.plan, ends: days.get(o.id)!.ends })); };
const paidEnds = async (db: AccountsDb, user: string) => orderEnds(await all<Order>(db, `SELECT id, plan, days, ${FROM} FROM pro_orders WHERE user_id = ? AND ${BEGUN}`, user));
/** What somebody paid for, as columns of a query about `user`, an expression in SQL: one query then says all there is to know of them. */
export const PAID = (user: string) => `(SELECT json_group_array(json_object('id', id, 'plan', plan, 'days', days, 'paid', coalesce(started, paid))) FROM pro_orders WHERE user_id = ${user} AND ${BEGUN}) AS orders, ${subsColumn(user)} AS subs`;
export interface PaidRow { orders: string; subs: string }
const lastOf = (ends: Ends) => Math.max(0, ...ends.map((e) => e.ends));
const paidUntil = async (db: AccountsDb, user: string) => lastOf(await paidEnds(db, user));

export interface ProNow { pro: number | null; plans: ProPlan[] }
const sayPro = (all: Ends, now: number): ProNow => { const ends = all.filter((e) => e.ends > now); return { pro: ends.length ? lastOf(ends) : null, plans: [...new Set(ends.map((e) => e.plan))] }; };
/** The same as it was read less than `most` ms ago, or null. */
export function proKept(db: AccountsDb, user: string, now: number, most = CACHE_MS): ProNow | null {
  const had = kept.get(db)?.get(user);
  return had && now - had.read < most ? sayPro(had.ends, now) : null;
}
/** Remembers what a query with PAID gave, and says what it comes to. */
export function keepPro(db: AccountsDb, user: string, row: PaidRow, now: number): ProNow {
  const ends = [...orderEnds(JSON.parse(row.orders) as Order[]), ...subEnds(JSON.parse(row.subs) as SubRow[])], known = kept.get(db) ?? new Map<string, { ends: Ends; read: number }>();
  if (known.size >= CACHE_SIZE) known.clear();
  kept.set(db, known.set(user, { ends, read: now }));
  return sayPro(ends, now);
}

/** Until when somebody has Pro, or null, and which lengths of it. Trouble with it must not stop an answer: they are then treated like anybody with a login. */
export async function proOf(db: AccountsDb, user: string, now = Date.now(), cached = false): Promise<ProNow> {
  const had = proKept(db, user, now, cached ? CACHE_MS : 0);
  if (had) return had;
  try {
    return keepPro(db, user, (await all<PaidRow>(db, `SELECT ${PAID("?1")}`, user))[0]!, now);
  } catch (e) {
    console.error("pro:", e);
    return proKept(db, user, now, Infinity) ?? { pro: null, plans: [] };
  }
}
export const proUntil = async (db: AccountsDb, user: string, now = Date.now()) => (await proOf(db, user, now)).pro;

// ---------------------------------------------------------------- the prices and credits

/** On the staging site credits are open until somebody closes them there. */
export async function saleOf(env: ProEnv): Promise<ProSale> {
  const db = env.ACCOUNTS!;
  const [r] = await all<{ value: string }>(db, "SELECT value FROM settings WHERE key = 'pro'");
  const saved = r && (JSON.parse(r.value) as ProSale), first: ProSale = { ...PRO.first, pack: { ...PRO.first.pack, on: env.STAGE === "staging" } };
  if (!saved) return first;
  // a price added after they were saved starts with its first one
  const of = (x: ProPrices, or: ProPrices) => ({ credits: x.credits ?? or.credits, day: x.day ?? or.day, month: x.month ?? or.month, year: x.year ?? or.year, ...offOf(x.off) });
  return { on: saved.on, ...of(saved, first), sub: { on: saved.sub?.on ?? false, ...of(saved.sub ?? first.sub, first.sub) }, pack: { ...first.pack, ...saved.pack, costs: { ...first.pack.costs, ...saved.pack?.costs } } };
}
const SOLD: ProSold[] = ["credits", "day", "month", "year"];
const offOf = (x: unknown): { off?: ProSold[] } => { const off = SOLD.filter((p) => Array.isArray(x) && x.includes(p)); return off.length ? { off } : {}; };

const saleKept = new WeakMap<AccountsDb, { sale: ProSale; read: number }>();
/** The same, kept for a few seconds: asked whenever a day's uses of something are used up. */
export async function saleNow(env: ProEnv, now = Date.now()): Promise<ProSale> {
  const db = env.ACCOUNTS!, had = saleKept.get(db);
  if (had && now - had.read < CACHE_MS) return had.sale;
  try {
    const sale = await saleOf(env);
    saleKept.set(db, { sale, read: now });
    return sale;
  } catch (e) {
    console.error("pro:", e);
    return had?.sale ?? PRO.first;
  }
}
/** What is sold one way, for the log of the administrators. */
const sold = (s: ProPrices & { on: boolean }) => (s.on ? (s.off ? SOLD.filter((p) => !s.off!.includes(p)).join(" ") : "on") : "off");
/** Credits that are not open yet are off for everybody else, like what is not sold at all. */
function asOffer({ sub, pack, ...once }: ProSale, all: boolean): ProOffer | null {
  const not: ProSold[] = pack.on || all ? [] : ["credits"];
  const way = ({ on, off, ...prices }: ProPrices & { on: boolean }) => (on || all ? { ...prices, ...offOf([...(off ?? []), ...not]), open: on } : null);
  return once.on || sub.on || all ? { once: way(once), sub: way(sub), pack } : null;
}
export const offersCredits = (o: ProOffer | null) => !!o && ((!!o.once && sellsCredits(o.once)) || (!!o.sub && sellsCredits(o.sub)));

/**
 * What anybody can buy now, for the prices on the landing page and the links to them. Kept for a few seconds: every plain page asks.
 * The staging site, which sells nothing without test keys, shows them all the same, so that these places can be looked at there: what is
 * open at its /app/admin/pro, or both ways while neither is.
 */
export async function openOffer(env: ProEnv, now = Date.now()): Promise<ProOffer | null> {
  const db = env.ACCOUNTS;
  if (!db || loginMode(env) === "off") return null;
  if (!env.STRIPE_SECRET_KEY && env.STAGE !== "staging") return null;
  const sale = await saleNow(env, now);
  return asOffer(env.STRIPE_SECRET_KEY || sale.on || sale.sub.on ? sale : { ...sale, on: true, sub: { ...sale.sub, on: true } }, false);
}
/** Whether everybody can buy a single day, and credits: the legal pages speak only of what is sold (legal.ts). */
export async function soldNow(env: ProEnv, now = Date.now()): Promise<{ day: boolean; credits: boolean }> {
  const o = await openOffer(env, now);
  return { day: [o?.once, o?.sub].some((s) => s && plansOf(s).includes("day")), credits: offersCredits(o) };
}
/** The legal pages with how long credits last now in them (DAYS_LEFT_OPEN). */
export const withDays = async (env: ProEnv, text: string) => (text.includes(DAYS_LEFT_OPEN) ? text.replaceAll(DAYS_LEFT_OPEN, String((env.ACCOUNTS ? await saleNow(env) : PRO.first).pack.days)) : text);
/** Whether anybody can buy it now, for the links to the prices. */
export const isSelling = async (env: ProEnv, now = Date.now()) => !!(await openOffer(env, now));
/** What somebody can buy: each way anybody once it is open, before that an administrator. null: nothing. cached: as it was a few seconds ago, for what only shows it. */
export async function offerFor(env: ProEnv, c: Caller | null, cached = false): Promise<ProOffer | null> {
  if (loginMode(env) === "off" || !env.STRIPE_SECRET_KEY) return null;
  return asOffer(await (cached ? saleNow(env) : saleOf(env)), isAdmin(c));
}
/** What somebody has in credits, and what uses take of them. */
export async function creditsFor(env: ProEnv, c: Caller, now = Date.now()): Promise<CreditsLeft> {
  const db = env.ACCOUNTS!, [sale, left, offer] = await Promise.all([saleNow(env, now), creditsLeft(db, c.person.id, now), offerFor(env, c)]);
  return { sold: offersCredits(offer), ...left, costs: sale.pack.costs };
}
/** What to say of credits to somebody whose uses of a feature are used up: null when they cannot help. */
export async function overCredits(env: ProEnv, c: Caller, f: Feature, now = Date.now()): Promise<OverCredits | null> {
  try {
    const { left, costs, sold } = await creditsFor(env, c, now);
    return costs[f] && (left || sold) ? { cost: costs[f], left, sold } : null;
  } catch (e) {
    console.error("credits:", e);
    return null;
  }
}
export function readSale(v: unknown): ProSale | string {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, sub = (r.sub && typeof r.sub === "object" ? r.sub : {}) as Record<string, unknown>, price = (x: unknown): x is number => Number.isInteger(x) && (x as number) > 0 && (x as number) <= PRO.most;
  if (typeof r.on !== "boolean" || typeof sub.on !== "boolean") return "These settings are not complete.";
  if (!price(r.credits) || !price(r.day) || !price(r.month) || !price(r.year)) return "Give each price in whole yuan.";
  if (!price(sub.credits) || !price(sub.day) || !price(sub.month) || !price(sub.year)) return "Give each price in whole dollars.";
  const pack = readPack(r.pack);
  if (typeof pack === "string") return pack;
  const out: ProSale = { on: r.on, credits: r.credits, day: r.day, month: r.month, year: r.year, ...offOf(r.off), sub: { on: sub.on, credits: sub.credits, day: sub.day, month: sub.month, year: sub.year, ...offOf(sub.off) }, pack };
  if ([out, out.sub].some((x) => x.on && SOLD.every((p) => (p === "credits" && !pack.on) || x.off?.includes(p)))) return "Sell at least one thing, or leave this way to administrators.";
  return out;
}

function readPack(v: unknown): CreditPack | string {
  const r = (v && typeof v === "object" ? v : {}) as { on?: unknown; size?: unknown; most?: unknown; days?: unknown; costs?: unknown }, given = (r.costs && typeof r.costs === "object" ? r.costs : {}) as Record<string, unknown>;
  const whole = (x: unknown, from: number, to: number): x is number => Number.isInteger(x) && (x as number) >= from && (x as number) <= to;
  if (typeof r.on !== "boolean") return "These settings are not complete.";
  if (!whole(r.size, 1, PRO.most)) return "Give the size of a pack as a whole number.";
  if (!whole(r.most, r.size, r.size * CREDITS.mostPacks) || r.most % r.size) return `The most credits at a time are a whole number of packs, up to ${CREDITS.mostPacks}.`;
  if (!whole(r.days, CREDITS.leastDays, CREDITS.mostDays)) return `Credits last a whole number of days, from ${CREDITS.leastDays} to ${CREDITS.mostDays}.`;
  const costs = {} as Record<Feature, number>;
  for (const f of FEATURES) {
    const n = Object.hasOwn(given, f) ? given[f] : null;
    if (!whole(n, 0, CREDITS.mostCost)) return `What a use takes is a whole number from 0 to ${CREDITS.mostCost}.`;
    costs[f] = n;
  }
  return { on: r.on, size: r.size, most: r.most, days: r.days, costs };
}

// ---------------------------------------------------------------- Stripe

/** The parts of Stripe's Checkout Session that are read here. */
interface Session { id: string; url: string | null; client_reference_id: string | null; status: string | null; payment_status: string; amount_total: number | null; currency: string | null; payment_intent: string | { id: string } | null }

const money = (o: { price: number; currency: ProCurrency }) => `${o.currency === "usd" ? "$" : "¥"}${o.price / 100}`;
const note = (title: string, text: string): Note => ({ title, text, action: { label: "Open Pro", href: PAGE } });

/** Marks an order as paid when Stripe's session says so. Any number of times, it counts once. */
async function settle(env: ProEnv, s: Session, now: number): Promise<Note | null> {
  const id = s.client_reference_id;
  if (!id || s.payment_status !== "paid") return null;
  const db = env.ACCOUNTS!, payment = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null;
  const [o] = await all<{ user_id: string | null; plan: ProPlan; price: number; currency: ProCurrency }>(db, "SELECT user_id, plan, price, currency FROM pro_orders WHERE id = ?", id);
  if (!o) {
    const c = await creditsPaid(db, id, s.id, payment, s.amount_total, s.currency, now);
    if (!c?.fresh) return null; // told before, or something else that is sold through the same Stripe account
    const what = `${c.credits} credits for ${money(c)}`;
    return c.user ? note("Somebody bought credits", `${what}.`) : note("Credits were paid for an account that is gone", `${what}. Send the money back in Stripe.`);
  }
  if (s.amount_total !== o.price || s.currency !== o.currency) {
    console.error("pro: an order paid with another amount:", id, s.amount_total, s.currency);
    return null;
  }
  const [got] = await all(db, "UPDATE pro_orders SET state = 'paid', paid = ?, payment = ?, session = ? WHERE id = ? AND state IN ('open', 'lapsed') RETURNING id", now, payment, s.id, id);
  if (!got) return null;
  forgetKept(db, o.user_id);
  const what = `${inWords(PRO.days[o.plan])} of Pro for ${money(o)}`;
  return o.user_id ? note("Somebody bought Pro", `${what}.`) : note("Pro was paid for an account that is gone", `${what}. Send the money back in Stripe.`);
}

const SUBS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded", "customer.subscription.updated", "customer.subscription.deleted"]);
/** POST /api/stripe: something happened to a payment. An answer other than 200 makes Stripe send it again later. */
export async function stripeHook(req: Request, env: ProEnv, later: (p: Promise<unknown>) => void, now = Date.now()): Promise<Response> {
  const say = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (loginMode(env) === "off" || !env.STRIPE_WEBHOOK_SECRET) return say(404, { error: "Not found." });
  if (req.method !== "POST") return say(405, { error: "Use POST." });
  const body = await req.text();
  if (!(await signedByStripe(body, req.headers.get("Stripe-Signature") ?? "", env.STRIPE_WEBHOOK_SECRET, now))) return say(400, { error: "Not signed by Stripe." });
  const e = JSON.parse(body) as { type: string; data: { object: unknown } }, db = env.ACCOUNTS!;
  if (SUBS.has(e.type)) {
    const heard = await subHeard(env, e.type, e.data.object, now);
    forgetKept(db, heard?.user ?? null);
    tell(env, heard?.note ?? null, later);
  }
  if (e.type === "checkout.session.completed" || e.type === "checkout.session.async_payment_succeeded") tell(env, await settle(env, e.data.object as Session, now), later);
  if (e.type === "charge.refunded") {
    // only all of it ends the days: a part sent back is between us and them
    const c = e.data.object as { payment_intent: string | null; customer: string | null; refunded: boolean };
    let found = false;
    if (c.refunded && c.payment_intent) for (const o of await all<{ user_id: string | null }>(db, "UPDATE pro_orders SET state = 'refunded' WHERE payment = ? AND state IN ('paid', 'asked') RETURNING user_id", c.payment_intent)) { found = true; forgetKept(db, o.user_id); }
    if (c.refunded && c.payment_intent && !found) found = await creditsRefunded(db, c.payment_intent);
    if (c.refunded && c.customer && !found) tell(env, await subRefunded(db, c.customer), later);
  }
  return say(200, { ok: true });
}
const tell = (env: ProEnv, n: Note | null, later: (p: Promise<unknown>) => void) => { if (n) later(send(env, n).catch((e) => console.error("pro note:", e))); };

// ---------------------------------------------------------------- the account page

/** The money goes back only to who did not use what it bought: the last day in which that can matter. */
const past = (env: ProEnv, c: Caller, now: number) => pastFree(env, c, now - PRO.refundDays * DAY, now);

async function proPage(env: ProEnv, c: Caller, now: number): Promise<ProPage> {
  const db = env.ACCOUNTS!, over = await past(env, c, now), [offer, reach, subs, bought, { left }, rows] = await Promise.all([
    offerFor(env, c), paidUntil(db, c.person.id), subsOf(db, c.person.id, now, over), creditOrders(db, c.person.id, now), creditsLeft(db, c.person.id, now),
    all<Paid & { plan: ProPlan; price: number; currency: ProCurrency; state: ProState; started: number | null }>(db, "SELECT id, plan, days, price, currency, state, paid, started FROM pro_orders WHERE user_id = ? AND paid IS NOT NULL ORDER BY paid DESC, id LIMIT 50", c.person.id),
  ]);
  const days = daysOf(rows.filter((r) => r.state === "paid" && (r.plan !== "day" || r.started)).map((r) => ({ ...r, paid: r.started ?? r.paid })));
  const orders = rows.map((r): ProOrder => {
    const d = days.get(r.id), day = r.plan === "day", by = r.paid + (day ? PRO.startDays : PRO.refundDays) * DAY;
    const open = r.state === "paid" && !r.started && by > now ? by : null;
    // days that wait behind others have not been used
    const used = open !== null && !day && over !== null && over >= dayOf(d!.starts);
    return { id: r.id, plan: r.plan, price: r.price / 100, currency: r.currency, paid: r.paid, starts: d?.starts ?? null, ends: d?.ends ?? null, state: r.state, back: used ? null : open, used, start: day ? open : null };
  });
  const until = Math.max(reach, ...subs.filter((s) => s.state === "active" || s.state === "late" || s.state === "ended").map((s) => s.until ?? 0));
  return { hides: await hiddenFor(env), until: until > now ? until : null, offer, orders, subs, credits: { left, orders: bought } };
}

/** Whoever runs the site can do something about it: a permission the key lacks, a wallet that is not switched on. */
function notOpened(e: unknown, c: Caller) {
  console.error("pro:", e);
  return new ProError(502, isAdmin(c) ? `The payment page could not be opened. ${(e as Error).message}` : "The payment page could not be opened. Try again in a minute.");
}

/** Stripe's page for something paid once. `words`: what the page says beside the button, in yuan only; `part`: where on the account page somebody comes back to. */
async function payOnce(env: ProEnv, origin: string, c: Caller, o: { id: string; price: number; usd: boolean; zh: boolean; name: string; words: string; part: "pro" | "credits" }, now: number): Promise<{ id: string; url: string }> {
  const back = `${origin}${APP}/account`;
  try {
    const s = await stripe<Session>(env, "checkout/sessions", {
      mode: "payment", client_reference_id: o.id, customer_email: c.person.email, locale: o.zh ? "zh" : "en",
      ...(o.usd ? {
        // sold by Managed Payments (prosub.ts), which takes no words of ours for its page: the name says how long it is good for
        "managed_payments[enabled]": "true",
        "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][tax_behavior]": "inclusive", "line_items[0][price_data][product_data][tax_code]": PRO.taxCode,
      } : {
        "allowed_payment_method_types[0]": "alipay", "allowed_payment_method_types[1]": "wechat_pay", "payment_method_options[wechat_pay][client]": "web",
        // we are the seller here: Managed Payments, where Stripe is, takes neither wallet and can be on by default for the account
        "managed_payments[enabled]": "false",
        // the price stays in yuan wherever the page is opened: both wallets need it
        "adaptive_pricing[enabled]": "false",
        "line_items[0][price_data][currency]": "cny",
        "custom_text[submit][message]": o.words,
        "payment_intent_data[metadata][order]": o.id,
      }),
      "line_items[0][price_data][product_data][name]": o.name,
      "line_items[0][quantity]": "1", "line_items[0][price_data][unit_amount]": String(o.price),
      expires_at: String(Math.floor(now / 1000) + PRO.payMinutes * 60),
      success_url: `${back}?paid=${o.id}#${o.part}`, cancel_url: `${back}#${o.part}`,
    }, { once: o.id });
    if (!s.url) throw new Error("Stripe gave no page to pay on");
    return { id: s.id, url: s.url };
  } catch (e) {
    throw notOpened(e, c);
  }
}

/** GET /api/account/pro is `what` "". POST /api/account/pro-<what>: buy { plan, lang, pay } gives the address to pay a day, 30 days or a year at, in yuan, or (pay "usd") a day by card; credits { credits, lang, pay } the one for credits, in yuan or (pay "usd") by card; credits-back { id } asks for the money for them; check { id } after coming back; start { id } begins a single day; refund { id }. subscribe { plan, lang }, cancel { id } and back { id } are for a subscription. */
export async function proApi(env: ProEnv, url: URL, c: Caller, what: string, b: Record<string, unknown>, later: (p: Promise<unknown>) => void, now = Date.now()): Promise<ProPage | { url: string }> {
  const db = env.ACCOUNTS!, user = c.person.id;
  switch (what) {
    case "":
      return proPage(env, c, now);
    case "buy": {
      const usd = b.pay === "usd", offer = await offerFor(env, c), sale = usd ? offer?.sub : offer?.once, plan = b.plan, zh = b.lang === "zh";
      if (!sale) throw new ProError(404, "Pro cannot be bought at the moment.");
      if (!isPlan(plan)) throw new ProError(400, "Choose a day, 30 days or a year.");
      if (usd && plan !== "day") throw new ProError(400, "Choose a month or a year.");
      if (!plansOf(sale).includes(plan)) throw new ProError(404, "Pro cannot be bought at the moment.");
      await notSubscribed(db, user);
      const [n] = await all<{ n: number }>(db, "SELECT count(*) AS n FROM pro_orders WHERE user_id = ? AND at > ?", user, now - DAY);
      if (n.n >= PRO.perDay) throw new ProError(429, "Too many orders today. Try again tomorrow.");
      const id = random(20), price = sale[plan] * 100, days = PRO.days[plan];
      await all(db, "INSERT INTO pro_orders (id, user_id, at, plan, days, price, currency) VALUES (?, ?, ?, ?, ?, ?, ?)", id, user, now, plan, days, price, usd ? "usd" : "cny");
      const single = plan === "day", soon = usd ? (zh ? `，${PRO.startDays} 天内启用` : `, start it within ${PRO.startDays} days`) : "";
      const s = await payOnce(env, url.origin, c, {
        id, price, usd, zh, part: "pro", name: (zh ? `Nichedawn Pro ${days} 天` : `Nichedawn Pro, ${inWords(days)}`) + soon,
        words: single ? (zh ? `请在 ${PRO.startDays} 天内到账号页启用，启用后 24 小时有效` : `Start it on your account page within ${PRO.startDays} days. It then lasts 24 hours`) : zh ? "一次性付款，到期不会自动续费" : "Paid once. It does not renew itself",
      }, now);
      await all(db, "UPDATE pro_orders SET session = ? WHERE id = ?", s.id, id);
      return { url: s.url };
    }
    case "credits": {
      const usd = b.pay === "usd", offer = await offerFor(env, c), sale = usd ? offer?.sub : offer?.once, zh = b.lang === "zh", credits = b.credits;
      if (!offer || !sale || !sellsCredits(sale)) throw new ProError(404, "Credits cannot be bought at the moment.");
      const { size, most, days } = offer.pack;
      if (!Number.isInteger(credits) || (credits as number) < size || (credits as number) > most || (credits as number) % size) throw new ProError(400, "Choose how many credits.");
      const [n] = await all<{ n: number }>(db, "SELECT count(*) AS n FROM credit_orders WHERE user_id = ? AND at > ?", user, now - DAY);
      if (n.n >= PRO.perDay) throw new ProError(429, "Too many orders today. Try again tomorrow.");
      const id = random(20), price = ((credits as number) / size) * sale.credits * 100;
      await all(db, "INSERT INTO credit_orders (id, user_id, at, credits, price, currency, days) VALUES (?, ?, ?, ?, ?, ?, ?)", id, user, now, credits, price, usd ? "usd" : "cny", days);
      const s = await payOnce(env, url.origin, c, { id, price, usd, zh, part: "credits", name: zh ? `Nichedawn 点数 ${credits} 点，${days} 天内有效` : `Nichedawn, ${credits} credits, good for ${days} days`, words: zh ? `付款后 ${days} 天内有效，过期作废` : `They are good for ${days} days after you pay` }, now);
      await all(db, "UPDATE credit_orders SET session = ? WHERE id = ?", s.id, id);
      return { url: s.url };
    }
    case "credits-back": {
      const o = await askBack(db, user, str(b.id), now);
      if (!o) throw new ProError(409, "This can no longer be sent back.");
      tell(env, note("Somebody wants the money for credits back", `${money(o)} for ${o.credits} credits. They do not count any more. Send the money back in Stripe: the order is then marked by itself.`), later);
      return proPage(env, c, now);
    }
    case "subscribe": {
      const sale = (await offerFor(env, c))?.sub;
      if (!sale || !isSubPlan(b.plan) || sale.off?.includes(b.plan)) throw new ProError(404, "Pro cannot be bought at the moment.");
      return subscribe(env, url.origin, c, sale, b, Math.max(await paidUntil(db, user), ...(await subsOf(db, user, now)).filter((s) => s.state === "active" || s.state === "ended").map((s) => s.until ?? 0)), now).catch((e) => { throw e instanceof ProError ? e : notOpened(e, c); });
    }
    case "cancel":
    case "back": {
      try {
        if (what === "cancel") await cancelSub(env, user, str(b.id), now);
        else tell(env, await subBack(env, user, str(b.id), now, await past(env, c, now)), later);
      } catch (e) {
        if (e instanceof ProError) throw e;
        console.error("pro:", e);
        throw new ProError(502, isAdmin(c) ? `Stripe did not take this. ${(e as Error).message}` : "Stripe did not take this. Try again in a minute.");
      }
      forgetKept(db, user);
      return proPage(env, c, now);
    }
    case "check": {
      const [o] = await all<{ session: string }>(db, "SELECT session FROM pro_orders WHERE id = ?1 AND user_id = ?2 AND state IN ('open', 'lapsed') AND session IS NOT NULL UNION ALL SELECT session FROM credit_orders WHERE id = ?1 AND user_id = ?2 AND state IN ('open', 'lapsed') AND session IS NOT NULL", str(b.id), user);
      // when Stripe does not answer now, its own message or the daily run settles it
      if (o && env.STRIPE_SECRET_KEY) await stripe<Session>(env, `checkout/sessions/${o.session}`).then(async (s) => tell(env, await settle(env, s, now), later)).catch((e) => console.error("pro:", e));
      else if (env.STRIPE_SECRET_KEY) await subCheck(env, user, str(b.id), now).then((r) => { if (r) { forgetKept(db, user); tell(env, r.note, later); } }).catch((e) => console.error("pro:", e));
      return proPage(env, c, now);
    }
    case "start": {
      const [o] = await all(db, "UPDATE pro_orders SET started = ? WHERE id = ? AND user_id = ? AND plan = 'day' AND state = 'paid' AND started IS NULL AND paid > ? RETURNING id", now, str(b.id), user, now - PRO.startDays * DAY);
      if (!o) throw new ProError(409, "This day can no longer be started.");
      forgetKept(db, user);
      return proPage(env, c, now);
    }
    case "refund": {
      if ((await proPage(env, c, now)).orders.some((o) => o.id === str(b.id) && o.used)) throw new ProError(409, USED);
      const [o] = await all<{ plan: ProPlan; price: number; currency: ProCurrency }>(db, "UPDATE pro_orders SET state = 'asked', asked = ? WHERE id = ? AND user_id = ? AND state = 'paid' AND started IS NULL AND paid > CASE plan WHEN 'day' THEN ? ELSE ? END RETURNING plan, price, currency", now, str(b.id), user, now - PRO.startDays * DAY, now - PRO.refundDays * DAY);
      if (!o) throw new ProError(409, "This can no longer be sent back.");
      forgetKept(db, user);
      tell(env, note("Somebody wants the money for Pro back", `${money(o)} for ${inWords(PRO.days[o.plan])}. It has ended for them already. Send the money back in Stripe: the order is then marked by itself.`), later);
      return proPage(env, c, now);
    }
  }
  throw new ProError(404, "Not found.");
}

/** The account is gone. Who paid what stays for the books, without whose it was. */
export async function forgetPro(db: AccountsDb, user: string) {
  await all(db, "DELETE FROM pro_orders WHERE user_id = ? AND paid IS NULL AND state = 'lapsed'", user);
  await all(db, "UPDATE pro_orders SET user_id = NULL WHERE user_id = ?", user);
  await forgetSubs(db, user);
  await forgetCredits(db, user);
  forgetKept(db, user);
}

// ---------------------------------------------------------------- the admin page and the daily run

/** Money to send back. */
export const countPro = async (db: AccountsDb) => (await all<{ n: number }>(db, "SELECT count(*) AS n FROM pro_orders WHERE state = 'asked'"))[0].n + (await countSubsBack(db)) + (await countCreditsBack(db));

const isLive = (env: ProEnv) => /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY ?? "");
export async function adminPro(env: ProEnv, now: number): Promise<AdminPro> {
  const db = env.ACCOUNTS!, at = `https://dashboard.stripe.com/${isLive(env) ? "" : "test/"}`, [sale, subs, credits, running, rows, paid] = await Promise.all([
    saleOf(env), adminSubs(db, at), adminCredits(db, at), subscribers(db, now),
    all<Omit<AdminProOrder, "stripe"> & { payment: string | null }>(db, "SELECT o.id, o.at, u.email, o.plan, o.price, o.currency, o.state, o.paid, o.asked, o.payment FROM pro_orders o LEFT JOIN user u ON u.id = o.user_id WHERE o.paid IS NOT NULL ORDER BY o.state <> 'asked', o.paid DESC, o.id LIMIT 100"),
    all<Paid & { user_id: string }>(db, `SELECT id, user_id, days, ${FROM} FROM pro_orders WHERE ${BEGUN} AND user_id IS NOT NULL`),
  ]);
  const by = new Map<string, Paid[]>();
  for (const p of paid) by.set(p.user_id, [...(by.get(p.user_id) ?? []), p]);
  const active = new Set([...running, ...[...by].filter(([, list]) => [...daysOf(list).values()].some((d) => d.ends > now)).map(([user]) => user)]).size;
  return {
    now, sale, active, subs, credits, keys: { secret: !!env.STRIPE_SECRET_KEY, hook: !!env.STRIPE_WEBHOOK_SECRET, live: isLive(env) },
    orders: rows.map(({ payment, ...r }) => ({ ...r, price: r.price / 100, stripe: payment && `${at}payments/${payment}` })),
  };
}

export async function saveSale(env: ProEnv, v: unknown, admin: string, now: number): Promise<AdminPro> {
  const db = env.ACCOUNTS!, sale = readSale(v);
  if (typeof sale === "string") throw new ProError(400, sale);
  if ((sale.on || sale.sub.on) && !(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET)) throw new ProError(409, "Add the keys of Stripe first: nobody could pay.");
  await all(db, "INSERT INTO settings (key, value, at) VALUES ('pro', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at", JSON.stringify(sale), now);
  saleKept.delete(db);
  await all(db, "INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'pro-sale', ?)", now, admin, `yuan ${sold(sale)}, dollars ${sold(sale.sub)}, credits ${sale.pack.on ? "on" : "off"} for ${sale.pack.days} days`);
  return adminPro(env, now);
}

/** The money for a subscription went back, and Stripe's message did not find it. */
export async function proDone(env: ProEnv, id: string, admin: string, now: number): Promise<AdminPro> {
  if (await subDone(env.ACCOUNTS!, id)) await all(env.ACCOUNTS!, "INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'pro-done', ?)", now, admin, id);
  return adminPro(env, now);
}

const ORDERS = ["pro_orders", "credit_orders"];
/** Once a day (the cron trigger): asks Stripe about orders still open after their page has closed, and drops old ones nobody paid. */
export async function sweepPro(env: ProEnv, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await sweepSubs(env, async (n) => n && send(env, n), now).catch((e) => console.error("pro:", e));
  if (env.STRIPE_SECRET_KEY) {
    for (const t of ORDERS) for (const o of await all<{ id: string; session: string }>(db, `SELECT id, session FROM ${t} WHERE state = 'open' AND session IS NOT NULL AND at < ? ORDER BY at LIMIT 40`, now - 2 * HOUR)) {
      try {
        const s = await stripe<Session>(env, `checkout/sessions/${o.session}`), n = await settle(env, s, now);
        if (n) await send(env, n);
        if (s.status === "expired") await all(db, `UPDATE ${t} SET state = 'lapsed' WHERE id = ? AND state = 'open'`, o.id);
      } catch (e) { console.error("pro:", e); }
    }
  }
  for (const t of ORDERS) {
    await all(db, `UPDATE ${t} SET state = 'lapsed' WHERE state = 'open' AND session IS NULL AND at < ?`, now - DAY);
    await all(db, `DELETE FROM ${t} WHERE state = 'lapsed' AND at < ?`, now - PRO.keepOpenDays * DAY);
  }
  await sweepCredits(db, now);
}
