/**
 * Nichedawn Pro: higher daily limits (rules.ts) and no sponsors, for people who pay. It is bought for 30 days or a year, once,
 * with Alipay or WeChat Pay on a page of Stripe's, and does not renew itself: neither of the two can be charged again.
 * A single day can be bought too. It waits until its owner starts it, for PRO.startDays days, and then lasts 24 hours.
 *
 * An order is written down before anybody is sent to Stripe. That it was paid we hear in three ways, and each settles it once:
 * Stripe tells us (/api/stripe, signed), the person comes back to the account page, or the daily run asks for what is still open.
 * Until when somebody has Pro is not stored: it follows from their paid orders, one after the other (daysOf).
 *
 * Until the administrator opens it (ProSale.on) nobody else can buy it, and the page with the prices is not there.
 */
import type { Caller } from "./account";
import { loginMode, type AccountsDb, type AuthEnv } from "./auth";
import { APP, PRO } from "./config";
import { HOME } from "./home";
import type { AdminPro, AdminProOrder, ProOrder, ProPage, ProPlan, ProSale, ProState } from "./me";
import { random } from "./tokens";
import { send, type Note, type WatchEnv } from "./watch";

/** STRIPE_SECRET_KEY starts the payments, STRIPE_WEBHOOK_SECRET proves that a message is from Stripe. Without the first nothing can be bought. */
export interface ProEnv extends AuthEnv, WatchEnv { STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string }
export class ProError extends Error { constructor(public status: number, message: string) { super(message); } }

const DAY = 86400_000, HOUR = 3600_000, PAGE = `${HOME}${APP}/admin/pro`;
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isPlan = (v: unknown): v is ProPlan => v === "day" || v === "month" || v === "year";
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
const kept = new WeakMap<AccountsDb, Map<string, { until: number; read: number }>>();
const forgetKept = (db: AccountsDb, user: string | null) => { if (user) kept.get(db)?.delete(user); };

/** Until when somebody has Pro, or null. Trouble with it must not stop an answer: they are then treated like anybody with a login. */
export async function proUntil(db: AccountsDb, user: string, now = Date.now(), cached = false): Promise<number | null> {
  const known = kept.get(db) ?? new Map<string, { until: number; read: number }>(), had = known.get(user);
  if (cached && had && now - had.read < CACHE_MS) return had.until > now ? had.until : null;
  try {
    const paid = await all<Paid>(db, `SELECT id, days, ${FROM} FROM pro_orders WHERE user_id = ? AND ${BEGUN}`, user);
    const until = Math.max(0, ...[...daysOf(paid).values()].map((d) => d.ends));
    if (known.size >= CACHE_SIZE) known.clear();
    kept.set(db, known.set(user, { until, read: now }));
    return until > now ? until : null;
  } catch (e) {
    console.error("pro:", e);
    return had && had.until > now ? had.until : null;
  }
}

// ---------------------------------------------------------------- the prices

export async function saleOf(db: AccountsDb): Promise<ProSale> {
  const [r] = await all<{ value: string }>(db, "SELECT value FROM settings WHERE key = 'pro'");
  return r ? { ...PRO.first, ...(JSON.parse(r.value) as ProSale) } : PRO.first;
}
/** The prices for somebody who can buy it: anybody once it is open, before that an administrator. */
export async function saleFor(env: ProEnv, c: Caller | null): Promise<ProSale | null> {
  if (loginMode(env) === "off" || !env.STRIPE_SECRET_KEY) return null;
  const sale = await saleOf(env.ACCOUNTS!);
  return sale.on || isAdmin(c) ? sale : null;
}
export function readSale(v: unknown): ProSale | string {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, price = (x: unknown): x is number => Number.isInteger(x) && (x as number) > 0 && (x as number) <= PRO.most;
  if (typeof r.on !== "boolean") return "These settings are not complete.";
  if (!price(r.day) || !price(r.month) || !price(r.year)) return "Give each price in whole yuan.";
  return { on: r.on, day: r.day, month: r.month, year: r.year };
}

// ---------------------------------------------------------------- Stripe

const VERSION = "2026-12-16.endive";
/** The parts of Stripe's Checkout Session that are read here. */
interface Session { id: string; url: string | null; client_reference_id: string | null; status: string | null; payment_status: string; amount_total: number | null; currency: string | null; payment_intent: string | { id: string } | null }

async function stripe<T>(env: ProEnv, path: string, form?: Record<string, string>, once?: string): Promise<T> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? "POST" : "GET", body: form && new URLSearchParams(form), signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Stripe-Version": VERSION, ...(once ? { "Idempotency-Key": once } : {}) },
  });
  const b = (await r.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!r.ok || !b) throw new Error(`Stripe ${path.split("?")[0]}: ${r.status} ${b?.error?.message ?? ""}`);
  return b;
}

/** Was this body signed by Stripe with our secret, in the last few minutes? */
export async function signedByStripe(body: string, header: string, secret: string, now = Date.now()): Promise<boolean> {
  const parts = header.split(",").map((p) => p.trim().split("=", 2)), t = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (!/^\d+$/.test(t) || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const [k, v] of parts) {
    if (k !== "v1" || !/^[0-9a-f]{64}$/.test(v ?? "")) continue;
    const mac = Uint8Array.from(v.match(/../g)!, (x) => parseInt(x, 16));
    if (await crypto.subtle.verify("HMAC", key, mac, new TextEncoder().encode(`${t}.${body}`))) return true;
  }
  return false;
}

const note = (title: string, text: string): Note => ({ title, text, action: { label: "Open Pro", href: PAGE } });

/** Marks an order as paid when Stripe's session says so. Any number of times, it counts once. */
async function settle(env: ProEnv, s: Session, now: number): Promise<Note | null> {
  const id = s.client_reference_id;
  if (!id || s.payment_status !== "paid") return null;
  const db = env.ACCOUNTS!, payment = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null;
  const [o] = await all<{ user_id: string | null; plan: ProPlan; price: number }>(db, "SELECT user_id, plan, price FROM pro_orders WHERE id = ?", id);
  if (!o) return null; // something else that is sold through the same Stripe account
  if (s.amount_total !== o.price || s.currency !== "cny") {
    console.error("pro: an order paid with another amount:", id, s.amount_total, s.currency);
    return null;
  }
  const [got] = await all(db, "UPDATE pro_orders SET state = 'paid', paid = ?, payment = ?, session = ? WHERE id = ? AND state IN ('open', 'lapsed') RETURNING id", now, payment, s.id, id);
  if (!got) return null;
  forgetKept(db, o.user_id);
  const what = `${inWords(PRO.days[o.plan])} of Pro for ¥${o.price / 100}`;
  return o.user_id ? note("Somebody bought Pro", `${what}.`) : note("Pro was paid for an account that is gone", `${what}. Send the money back in Stripe.`);
}

/** POST /api/stripe: something happened to a payment. An answer other than 200 makes Stripe send it again later. */
export async function stripeHook(req: Request, env: ProEnv, later: (p: Promise<unknown>) => void, now = Date.now()): Promise<Response> {
  const say = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (loginMode(env) === "off" || !env.STRIPE_WEBHOOK_SECRET) return say(404, { error: "Not found." });
  if (req.method !== "POST") return say(405, { error: "Use POST." });
  const body = await req.text();
  if (!(await signedByStripe(body, req.headers.get("Stripe-Signature") ?? "", env.STRIPE_WEBHOOK_SECRET, now))) return say(400, { error: "Not signed by Stripe." });
  const e = JSON.parse(body) as { type: string; data: { object: unknown } }, db = env.ACCOUNTS!;
  if (e.type === "checkout.session.completed" || e.type === "checkout.session.async_payment_succeeded") tell(env, await settle(env, e.data.object as Session, now), later);
  if (e.type === "charge.refunded") {
    // only all of it ends the days: a part sent back is between us and them
    const c = e.data.object as { payment_intent: string | null; refunded: boolean };
    if (c.refunded && c.payment_intent) for (const o of await all<{ user_id: string | null }>(db, "UPDATE pro_orders SET state = 'refunded' WHERE payment = ? AND state IN ('paid', 'asked') RETURNING user_id", c.payment_intent)) forgetKept(db, o.user_id);
  }
  return say(200, { ok: true });
}
const tell = (env: ProEnv, n: Note | null, later: (p: Promise<unknown>) => void) => { if (n) later(send(env, n).catch((e) => console.error("pro note:", e))); };

// ---------------------------------------------------------------- the account page

async function proPage(env: ProEnv, c: Caller, now: number): Promise<ProPage> {
  const db = env.ACCOUNTS!, [sale, until, rows] = await Promise.all([
    saleFor(env, c), proUntil(db, c.person.id, now),
    all<Paid & { plan: ProPlan; price: number; state: ProState; started: number | null }>(db, "SELECT id, plan, days, price, state, paid, started FROM pro_orders WHERE user_id = ? AND paid IS NOT NULL ORDER BY paid DESC, id LIMIT 50", c.person.id),
  ]);
  const days = daysOf(rows.filter((r) => r.state === "paid" && (r.plan !== "day" || r.started)).map((r) => ({ ...r, paid: r.started ?? r.paid })));
  const orders = rows.map((r): ProOrder => {
    const d = days.get(r.id), day = r.plan === "day", by = r.paid + (day ? PRO.startDays : PRO.refundDays) * DAY;
    const open = r.state === "paid" && !r.started && by > now ? by : null;
    return { id: r.id, plan: r.plan, price: r.price / 100, paid: r.paid, starts: d?.starts ?? null, ends: d?.ends ?? null, state: r.state, back: open, start: day ? open : null };
  });
  return { until, sale, trial: !!sale && !sale.on, orders };
}

/** GET /api/account/pro is `what` "". POST /api/account/pro-<what>: buy { plan, lang } gives the address to pay at; check { id } after coming back; start { id } begins a single day; refund { id }. */
export async function proApi(env: ProEnv, url: URL, c: Caller, what: string, b: Record<string, unknown>, later: (p: Promise<unknown>) => void, now = Date.now()): Promise<ProPage | { url: string }> {
  const db = env.ACCOUNTS!, user = c.person.id;
  switch (what) {
    case "":
      return proPage(env, c, now);
    case "buy": {
      const sale = await saleFor(env, c), plan = b.plan, zh = b.lang === "zh";
      if (!sale) throw new ProError(404, "Pro cannot be bought at the moment.");
      if (!isPlan(plan)) throw new ProError(400, "Choose a day, 30 days or a year.");
      const [n] = await all<{ n: number }>(db, "SELECT count(*) AS n FROM pro_orders WHERE user_id = ? AND at > ?", user, now - DAY);
      if (n.n >= PRO.perDay) throw new ProError(429, "Too many orders today. Try again tomorrow.");
      const id = random(20), price = sale[plan] * 100, days = PRO.days[plan], back = `${url.origin}${APP}/account`;
      await all(db, "INSERT INTO pro_orders (id, user_id, at, plan, days, price) VALUES (?, ?, ?, ?, ?, ?)", id, user, now, plan, days, price);
      try {
        const s = await stripe<Session>(env, "checkout/sessions", {
          mode: "payment", client_reference_id: id, customer_email: c.person.email, locale: zh ? "zh" : "en",
          "allowed_payment_method_types[0]": "alipay", "allowed_payment_method_types[1]": "wechat_pay", "payment_method_options[wechat_pay][client]": "web",
          // we are the seller here: Managed Payments, where Stripe is, takes neither wallet and can be on by default for the account
          "managed_payments[enabled]": "false",
          // the price stays in yuan wherever the page is opened: both wallets need it
          "adaptive_pricing[enabled]": "false",
          "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "cny", "line_items[0][price_data][unit_amount]": String(price),
          "line_items[0][price_data][product_data][name]": zh ? `Nichedawn Pro ${days} 天` : `Nichedawn Pro, ${inWords(days)}`,
          "custom_text[submit][message]": plan === "day"
            ? (zh ? `请在 ${PRO.startDays} 天内到账号页启用，启用后 24 小时有效` : `Start it on your account page within ${PRO.startDays} days. It then lasts 24 hours`)
            : zh ? "一次性付款，到期不会自动续费" : "Paid once. It does not renew itself",
          "payment_intent_data[metadata][order]": id,
          expires_at: String(Math.floor(now / 1000) + PRO.payMinutes * 60),
          success_url: `${back}?paid=${id}#pro`, cancel_url: `${back}#pro`,
        }, id);
        if (!s.url) throw new Error("Stripe gave no page to pay on");
        await all(db, "UPDATE pro_orders SET session = ? WHERE id = ?", s.id, id);
        return { url: s.url };
      } catch (e) {
        console.error("pro:", e);
        // whoever runs the site can do something about it: a permission the key lacks, a wallet that is not switched on
        throw new ProError(502, isAdmin(c) ? `The payment page could not be opened. ${(e as Error).message}` : "The payment page could not be opened. Try again in a minute.");
      }
    }
    case "check": {
      const [o] = await all<{ session: string }>(db, "SELECT session FROM pro_orders WHERE id = ? AND user_id = ? AND state IN ('open', 'lapsed') AND session IS NOT NULL", str(b.id), user);
      // when Stripe does not answer now, its own message or the daily run settles it
      if (o && env.STRIPE_SECRET_KEY) await stripe<Session>(env, `checkout/sessions/${o.session}`).then(async (s) => tell(env, await settle(env, s, now), later)).catch((e) => console.error("pro:", e));
      return proPage(env, c, now);
    }
    case "start": {
      const [o] = await all(db, "UPDATE pro_orders SET started = ? WHERE id = ? AND user_id = ? AND plan = 'day' AND state = 'paid' AND started IS NULL AND paid > ? RETURNING id", now, str(b.id), user, now - PRO.startDays * DAY);
      if (!o) throw new ProError(409, "This day can no longer be started.");
      forgetKept(db, user);
      return proPage(env, c, now);
    }
    case "refund": {
      const [o] = await all<{ plan: ProPlan; price: number }>(db, "UPDATE pro_orders SET state = 'asked', asked = ? WHERE id = ? AND user_id = ? AND state = 'paid' AND started IS NULL AND paid > CASE plan WHEN 'day' THEN ? ELSE ? END RETURNING plan, price", now, str(b.id), user, now - PRO.startDays * DAY, now - PRO.refundDays * DAY);
      if (!o) throw new ProError(409, "This can no longer be sent back.");
      forgetKept(db, user);
      tell(env, note("Somebody wants the money for Pro back", `¥${o.price / 100} for ${inWords(PRO.days[o.plan])}. It has ended for them already. Send the money back in Stripe: the order is then marked by itself.`), later);
      return proPage(env, c, now);
    }
  }
  throw new ProError(404, "Not found.");
}

/** The account is gone. Who paid what stays for the books, without whose it was. */
export async function forgetPro(db: AccountsDb, user: string) {
  await all(db, "DELETE FROM pro_orders WHERE user_id = ? AND paid IS NULL AND state = 'lapsed'", user);
  await all(db, "UPDATE pro_orders SET user_id = NULL WHERE user_id = ?", user);
  forgetKept(db, user);
}

// ---------------------------------------------------------------- the admin page and the daily run

/** Money to send back. */
export const countPro = async (db: AccountsDb) => (await all<{ n: number }>(db, "SELECT count(*) AS n FROM pro_orders WHERE state = 'asked'"))[0].n;

const isLive = (env: ProEnv) => /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY ?? "");
export async function adminPro(env: ProEnv, now: number): Promise<AdminPro> {
  const db = env.ACCOUNTS!, [sale, rows, paid] = await Promise.all([
    saleOf(db),
    all<Omit<AdminProOrder, "stripe"> & { payment: string | null }>(db, "SELECT o.id, o.at, u.email, o.plan, o.price, o.state, o.paid, o.asked, o.payment FROM pro_orders o LEFT JOIN user u ON u.id = o.user_id WHERE o.paid IS NOT NULL ORDER BY o.state <> 'asked', o.paid DESC, o.id LIMIT 100"),
    all<Paid & { user_id: string }>(db, `SELECT id, user_id, days, ${FROM} FROM pro_orders WHERE ${BEGUN} AND user_id IS NOT NULL`),
  ]);
  const by = new Map<string, Paid[]>();
  for (const p of paid) by.set(p.user_id, [...(by.get(p.user_id) ?? []), p]);
  const active = [...by.values()].filter((list) => [...daysOf(list).values()].some((d) => d.ends > now)).length;
  return {
    now, sale, active, keys: { secret: !!env.STRIPE_SECRET_KEY, hook: !!env.STRIPE_WEBHOOK_SECRET, live: isLive(env) },
    orders: rows.map(({ payment, ...r }) => ({ ...r, price: r.price / 100, stripe: payment && `https://dashboard.stripe.com/${isLive(env) ? "" : "test/"}payments/${payment}` })),
  };
}

export async function saveSale(env: ProEnv, v: unknown, admin: string, now: number): Promise<AdminPro> {
  const db = env.ACCOUNTS!, sale = readSale(v);
  if (typeof sale === "string") throw new ProError(400, sale);
  if (sale.on && !(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET)) throw new ProError(409, "Add the keys of Stripe first: nobody could pay.");
  await all(db, "INSERT INTO settings (key, value, at) VALUES ('pro', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at", JSON.stringify(sale), now);
  await all(db, "INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'pro-sale', ?)", now, admin, sale.on ? "on" : "off");
  return adminPro(env, now);
}

/** Once a day (the cron trigger): asks Stripe about orders still open after their page has closed, and drops old ones nobody paid. */
export async function sweepPro(env: ProEnv, now = Date.now()) {
  const db = env.ACCOUNTS!;
  if (env.STRIPE_SECRET_KEY) {
    for (const o of await all<{ id: string; session: string }>(db, "SELECT id, session FROM pro_orders WHERE state = 'open' AND session IS NOT NULL AND at < ? ORDER BY at LIMIT 40", now - 2 * HOUR)) {
      try {
        const s = await stripe<Session>(env, `checkout/sessions/${o.session}`), n = await settle(env, s, now);
        if (n) await send(env, n);
        if (s.status === "expired") await all(db, "UPDATE pro_orders SET state = 'lapsed' WHERE id = ? AND state = 'open'", o.id);
      } catch (e) { console.error("pro:", e); }
    }
  }
  await all(db, "UPDATE pro_orders SET state = 'lapsed' WHERE state = 'open' AND session IS NULL AND at < ?", now - DAY);
  await all(db, "DELETE FROM pro_orders WHERE state = 'lapsed' AND at < ?", now - PRO.keepOpenDays * DAY);
}
