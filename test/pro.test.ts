// Pro from the order to the last day, through the Worker. Stripe is answered here: no network.
import { describe, expect, test } from "bun:test";
import { LIMITS, MINE, PRO } from "../src/config";
import { FEATURES } from "../src/features";
import { FEATURE } from "../web/lib/features";
import type { AdminHome, AdminLimits, AdminPro, AdminUserPage, DayOver, Me, ProPage, SponsorsNow, UsesToday } from "../src/me";
import { landingPrices, pricingFiles, yearSaves } from "../src/pricing";
import { llmsText } from "../src/llms";
import { daysOf, isSelling, openOffer, readSale, signedByStripe, sweepPro } from "../src/pro";
import { sweepSubs, type Subscription } from "../src/prosub";
import { onlySelling, withSelling } from "../src/selling";
import { sitemap } from "../src/summary";
import { toZh } from "../src/tozh";
import { noTrial, site } from "./help/site";

const { pack } = PRO.first, SUB = { on: false, credits: 5, day: 1, month: 9, year: 79 }, NOT = { off: ["credits" as const] };
const DAY = 86400_000, HOOK = "whsec_test", KEYS = { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: HOOK };
const frames = pricingFiles(await Bun.file("web/blog/index.html").text(), await Bun.file("web/landing/index.html").text());

const sign = async (body: string, secret = HOOK, t = Math.floor(Date.now() / 1000)) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)));
  return `t=${t},v1=${"0".repeat(64)},v1=${[...mac].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
};

type Session = { id: string; url: string; client_reference_id: string; status: string; payment_status: string; amount_total: number; currency: string; payment_intent: string | null; subscription?: string };

/** A site with Stripe behind it, its administrator, and Mei, who wants Pro. */
async function open(on = true, keys: object = KEYS) {
  const files = (r: Request) => frames[new URL(r.url).pathname.replace("/pricing/", "")];
  const s = noTrial(site({ LOGIN: "on", ...keys })), assets = s.env.ASSETS.fetch.bind(s.env.ASSETS);
  s.env.ASSETS = { fetch: async (r: Request) => (files(r) ? new Response(files(r), { headers: { "Content-Type": "text/plain" } }) : assets(r)) } as unknown as Fetcher;
  const sessions = new Map<string, Session>(), forms: { form: URLSearchParams; headers: Headers }[] = [], stripe = { down: false, noSubs: false }, subs = new Map<string, Subscription>();
  const others = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    const url = String(i instanceof Request ? i.url : i);
    if (!url.startsWith("https://api.stripe.com/")) return others(i, init);
    if (stripe.down) return Response.json({ error: { message: "no" } }, { status: 500 });
    const sub = url.split("/subscriptions")[1];
    if (sub !== undefined) {
      if (stripe.noSubs) return Response.json({ error: { message: "The provided key does not have the required permissions" } }, { status: 403 });
      const x = subs.get(sub.slice(1));
      if (!x) return Response.json({ data: [] });
      if (init?.method === "DELETE") Object.assign(x, { status: "canceled", ended_at: Math.floor(Date.now() / 1000) });
      else if (init?.method === "POST") x.cancel_at_period_end = new URLSearchParams(String(init.body)).get("cancel_at_period_end") === "true";
      return Response.json(x);
    }
    const id = url.split("/sessions/")[1];
    if (id) return Response.json(sessions.get(id));
    const form = new URLSearchParams(String(init!.body));
    forms.push({ form, headers: new Headers(init!.headers) });
    const made: Session = { id: `cs_${sessions.size}`, url: `https://checkout.stripe.com/c/${sessions.size}`, client_reference_id: form.get("client_reference_id")!, status: "open", payment_status: "unpaid", amount_total: Number(form.get("line_items[0][price_data][unit_amount]")), currency: form.get("line_items[0][price_data][currency]")!, payment_intent: null };
    sessions.set(made.id, made);
    return Response.json(made);
  }) as typeof fetch;
  const boss = s.browser(), mei = s.browser();
  await boss.byCode("boss@x.test");
  await mei.byCode("mei@x.test");
  if (on) expect((await boss.ask("/api/admin/pro-sale", { body: { ...PRO.first, on: true } })).status).toBe(200);
  const hook = async (type: string, object: object, signature?: string) => {
    const body = JSON.stringify({ id: "evt", type, data: { object } });
    return s.browser().ask("/api/stripe", { method: "POST", body: JSON.parse(body), headers: { "Stripe-Signature": signature ?? (await sign(body)) } });
  };
  const buy = async (plan = "month", who = mei) => { const r = await who.ask("/api/account/pro-buy", { body: { plan, lang: "zh" } }); expect(r.status).toBe(200); return [...sessions.values()].at(-1)!; };
  /** Stripe has the money. */
  const pay = (x: Session) => Object.assign(x, { status: "complete", payment_status: "paid", payment_intent: `pi_${x.id}` });
  const page = (who = mei) => who.json<ProPage>("/api/account/pro");
  const id = (e = "mei@x.test") => s.rows<{ id: string }>("SELECT id FROM user WHERE email = ?", e)[0].id;
  return { s, boss, mei, subs, sessions, forms, stripe, hook, buy, pay, page, id, bought: async (plan = "month") => { const x = pay(await buy(plan)); await hook("checkout.session.completed", x); return x; } };
}
const near = (a: number | null, b: number) => expect(Math.abs(a! - b)).toBeLessThan(60_000);

describe("the days", () => {
  test("one order after the other, and a gap is not filled", () => {
    const d = daysOf([{ id: "b", days: 365, paid: 10 * DAY }, { id: "a", days: 30, paid: 0 }, { id: "c", days: 30, paid: 1000 * DAY }]);
    expect([d.get("a"), d.get("b"), d.get("c")]).toEqual([{ starts: 0, ends: 30 * DAY }, { starts: 30 * DAY, ends: 395 * DAY }, { starts: 1000 * DAY, ends: 1030 * DAY }]);
  });
  test("prices are whole yuan, and what a year saves is worked out from them", () => {
    expect(readSale({ on: true, credits: 33, day: 5, month: 60, year: 528, sub: SUB, pack })).toEqual({ on: true, credits: 33, day: 5, month: 60, year: 528, sub: SUB, pack });
    for (const month of [0, -1, 1.5, "60", null]) expect(readSale({ on: true, credits: 33, day: 5, month, year: 528, sub: SUB, pack })).toContain("whole yuan");
    expect(readSale({ on: true, credits: 33, month: 60, year: 528, sub: SUB, pack })).toContain("whole yuan");
    expect([yearSaves(PRO.first), yearSaves({ month: 10, year: 200 })]).toEqual([27, 0]);
  });
  test("a signature of somebody else, of another body or of an hour ago is none", async () => {
    const good = await sign("{}");
    expect(await signedByStripe("{}", good, HOOK)).toBe(true);
    expect(await signedByStripe("{} ", good, HOOK)).toBe(false);
    expect(await signedByStripe("{}", await sign("{}", "whsec_other"), HOOK)).toBe(false);
    expect(await signedByStripe("{}", await sign("{}", HOOK, Math.floor(Date.now() / 1000) - 3600), HOOK)).toBe(false);
    for (const bad of ["", "t=1", "v1=ab", "t=x,v1=y"]) expect(await signedByStripe("{}", bad, HOOK)).toBe(false);
  });
});

describe("while it is closed", () => {
  test("only an administrator can buy it or open the page with the prices", async () => {
    const { s, mei, boss, page } = await open(false);
    expect(await page()).toEqual({ hides: null, until: null, offer: null, orders: [], subs: [], credits: { left: 0, orders: [] } });
    expect((await mei.ask("/api/account/pro-buy", { body: { plan: "month" } })).status).toBe(404);
    expect([(await mei.ask("/pricing")).status, (await s.browser().ask("/pricing/zh")).status, (await boss.ask("/pricing")).status]).toEqual([404, 404, 200]);
    expect((await boss.ask("/pricing")).headers.get("X-Robots-Tag")).toBe("noindex");
    expect([(await mei.json<Me>("/api/me")).sold, (await boss.json<Me>("/api/me")).sold]).toEqual([false, true]);
    expect((await page(boss)).offer).toEqual({ once: { credits: 33, day: 5, month: 60, year: 528, open: false }, sub: { credits: 5, day: 1, month: 9, year: 79, open: false }, pack });
  });
  test("it cannot be opened without the keys, and nothing is sold without them", async () => {
    const { boss, page, hook } = await open(false, {});
    expect((await boss.ask("/api/admin/pro-sale", { body: { ...PRO.first, on: true } })).status).toBe(409);
    expect((await page(boss)).offer).toBeNull();
    expect((await hook("checkout.session.completed", {})).status).toBe(404);
    expect((await boss.json<AdminPro>("/api/admin/pro")).keys).toEqual({ secret: false, hook: false, live: false });
  });
});

describe("buying it", () => {
  test("Stripe is asked for one payment in yuan by the two wallets, and the days come once it is paid", async () => {
    const { s, mei, forms, buy, pay, hook, page, boss, id } = await open(), x = await buy("year"), { form, headers } = forms[0];
    expect(Object.fromEntries(form)).toMatchObject({ mode: "payment", "managed_payments[enabled]": "false", "allowed_payment_method_types[0]": "alipay", "allowed_payment_method_types[1]": "wechat_pay", "payment_method_options[wechat_pay][client]": "web", "line_items[0][price_data][currency]": "cny", "line_items[0][price_data][unit_amount]": "52800", locale: "zh", customer_email: "mei@x.test" });
    expect(headers.get("Idempotency-Key")).toBe(form.get("client_reference_id"));
    expect(form.get("success_url")).toBe(`https://x.test/app/account?paid=${x.client_reference_id}#pro`);
    // finished but not paid yet: nothing
    await hook("checkout.session.completed", x);
    expect((await page()).until).toBeNull();
    pay(x);
    // told twice, and it counts once
    for (const type of ["checkout.session.async_payment_succeeded", "checkout.session.completed"]) expect((await hook(type, x)).status).toBe(200);
    const p = await page();
    near(p.until, Date.now() + 365 * DAY);
    expect(p.orders).toMatchObject([{ plan: "year", price: 528, state: "paid" }]);
    expect((await mei.json<Me>("/api/me")).user!.pro).toBe(p.until);
    expect((await boss.json<AdminUserPage>(`/api/admin/user?id=${id()}`)).pro).toBe(p.until);
    expect((await boss.json<AdminPro>("/api/admin/pro"))).toMatchObject({ active: 1, orders: [{ email: "mei@x.test", price: 528, stripe: "https://dashboard.stripe.com/test/payments/pi_cs_0" }] });
    expect(s.rows("SELECT count(*) AS n FROM pro_orders")).toEqual([{ n: 1 }]);
  });
  test("a second one is added to the end", async () => {
    const { bought, page } = await open();
    await bought();
    await bought("year");
    near((await page()).until, Date.now() + 395 * DAY);
  });
  test("a message nobody signed, of another amount or about something else gives nothing", async () => {
    const { buy, pay, hook, page } = await open(), x = pay(await buy());
    expect((await hook("checkout.session.completed", x, "t=1,v1=00")).status).toBe(400);
    expect((await hook("checkout.session.completed", { ...x, amount_total: 1 })).status).toBe(200);
    expect((await hook("checkout.session.completed", { ...x, currency: "jpy" })).status).toBe(200);
    expect((await hook("checkout.session.completed", { ...x, client_reference_id: null })).status).toBe(200);
    expect((await page()).until).toBeNull();
  });
  test("coming back settles it without the message, for the person who ordered only", async () => {
    const { s, boss, mei, buy, pay } = await open(), x = await buy(), body = { id: x.client_reference_id };
    expect((await mei.json<ProPage>("/api/account/pro-check", { body })).until).toBeNull();
    pay(x);
    await boss.ask("/api/account/pro-check", { body });
    expect(s.rows("SELECT state FROM pro_orders")).toEqual([{ state: "open" }]);
    near((await mei.json<ProPage>("/api/account/pro-check", { body })).until, Date.now() + 30 * DAY);
  });
  test("Stripe down: it says so; too many orders and another site's page are refused", async () => {
    const { mei, boss, stripe, buy } = await open();
    expect((await mei.ask("/api/account/pro-buy", { body: { plan: "month" }, headers: { Origin: "https://evil.test" } })).status).toBe(403);
    expect((await mei.ask("/api/account/pro-buy", { body: { plan: "ever" } })).status).toBe(400);
    stripe.down = true;
    const no = await mei.ask("/api/account/pro-buy", { body: { plan: "month" } });
    expect([no.status, await no.json()]).toEqual([502, { error: "The payment page could not be opened. Try again in a minute." }]);
    // an administrator hears what Stripe said
    expect(await boss.json("/api/account/pro-buy", { body: { plan: "month" } })).toEqual({ error: "The payment page could not be opened. Stripe checkout/sessions: 500 no" });
    stripe.down = false;
    for (let i = 1; i < PRO.perDay; i++) await buy();
    expect((await mei.ask("/api/account/pro-buy", { body: { plan: "month" } })).status).toBe(429);
  });
  test("the daily run finds a payment nobody told us of, and drops what was never paid", async () => {
    const { s, buy, pay, page } = await open(), missed = await buy(), left = await buy();
    pay(missed);
    left.status = "expired";
    await sweepPro(s.env, Date.now() + 3 * 3600_000);
    expect((await page()).until).not.toBeNull();
    expect(s.rows("SELECT state FROM pro_orders ORDER BY state")).toEqual([{ state: "lapsed" }, { state: "paid" }]);
    await sweepPro(s.env, Date.now() + (PRO.keepOpenDays + 1) * DAY);
    expect(s.rows("SELECT state FROM pro_orders")).toEqual([{ state: "paid" }]);
  });
});

describe("the money back is for who did not use it", () => {
  const today = (ago = 0) => new Date(Date.now() - ago * DAY).toISOString().slice(0, 10);
  const uses = (o: Awaited<ReturnType<typeof open>>, n: number, ago = 0) => o.s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, 'check', ?) ON CONFLICT (user_id, day, feature) DO UPDATE SET n = excluded.n", o.id(), today(ago), n as never);
  /** Limits are in force: the money goes back up to LIMITS.first[..].member of each. */
  const limited = async () => { const o = await open(); expect((await o.boss.ask("/api/admin/limits", { body: { on: true, features: LIMITS.first } })).status).toBe(200); return o; };
  const free = LIMITS.first.check.member!;
  const refund = (o: Awaited<ReturnType<typeof open>>, x: Session) => o.mei.ask("/api/account/pro-refund", { body: { id: x.client_reference_id } });

  test("one use past the limit for money back on any day, and it stays paid", async () => {
    const o = await limited(), x = await o.bought();
    uses(o, free);
    expect((await o.page()).orders[0]).toMatchObject({ used: false });
    expect((await o.page()).orders[0].back).not.toBeNull();
    uses(o, free + 1);
    expect((await o.page()).orders[0]).toMatchObject({ used: true, back: null });
    const no = await refund(o, x);
    expect([no.status, await no.json()]).toEqual([409, { error: "It was used past the limit for money back, so it cannot be sent back." }]);
    near((await o.page()).until, Date.now() + 30 * DAY);
    // a day later the day before still counts
    o.s.rows("UPDATE feature_uses SET day = ?", today(1));
    o.s.rows("UPDATE pro_orders SET paid = paid - ?", String(DAY));
    expect((await refund(o, x)).status).toBe(409);
  });
  test("what was used before it was bought does not count, nor what other days were used for that come first", async () => {
    const o = await limited(), x = await o.bought();
    uses(o, free + 5, 2);
    expect((await o.page()).orders[0].used).toBe(false);
    const y = await o.bought("year");
    uses(o, free + 1);
    expect((await o.page()).orders.map((r) => [r.plan, r.used]).sort()).toEqual([["month", true], ["year", false]]);
    expect([(await refund(o, x)).status, (await refund(o, y)).status]).toEqual([409, 200]);
  });
  test("while nobody is limited nothing is past the limits", async () => {
    const o = await limited(), x = await o.bought();
    await o.boss.ask("/api/admin/limits", { body: { on: false, features: LIMITS.first } });
    uses(o, 90);
    expect((await refund(o, x)).status).toBe(200);
  });
});

describe("a single day", () => {
  const act = (o: Awaited<ReturnType<typeof open>>, what: string, x: Session, who = o.mei) => who.ask(`/api/account/pro-${what}`, { body: { id: x.client_reference_id } });
  const older = (o: Awaited<ReturnType<typeof open>>, x: Session, days: number) => o.s.rows("UPDATE pro_orders SET paid = paid - ? WHERE id = ?", String(days * DAY), x.client_reference_id);
  test("waits until its owner starts it, once, and then lasts 24 hours", async () => {
    const o = await open(), x = await o.bought("day"), before = await o.page();
    expect(o.forms[0].form.get("line_items[0][price_data][unit_amount]")).toBe("500");
    expect(o.forms[0].form.get("custom_text[submit][message]")).toContain("7 天内");
    expect([before.until, before.orders[0].starts]).toEqual([null, null]);
    near(before.orders[0].start, Date.now() + PRO.startDays * DAY);
    expect((await o.boss.json<AdminPro>("/api/admin/pro")).active).toBe(0);
    expect((await act(o, "start", x, o.boss)).status).toBe(409);
    const p = (await (await act(o, "start", x)).json()) as ProPage;
    near(p.until, Date.now() + DAY);
    expect(p.orders[0]).toMatchObject({ start: null, back: null, ends: p.until });
    expect((await o.boss.json<AdminPro>("/api/admin/pro")).active).toBe(1);
    // neither again nor back
    expect([(await act(o, "start", x)).status, (await act(o, "refund", x)).status]).toEqual([409, 409]);
    expect((await o.page()).until).toBe(p.until);
  });
  test("started days late in the week still lasts 24 hours, and is over after them", async () => {
    const o = await open(), x = await o.bought("day");
    older(o, x, 6);
    near(((await (await act(o, "start", x)).json()) as ProPage).until, Date.now() + DAY);
    o.s.rows("UPDATE pro_orders SET started = started - ?", String(DAY + 1000));
    expect((await o.page()).until).toBeNull();
  });
  test("not started in time it is gone, without the money", async () => {
    const o = await open(), x = await o.bought("day");
    older(o, x, PRO.startDays + 1);
    expect((await o.page()).orders[0]).toMatchObject({ starts: null, start: null, back: null, state: "paid" });
    expect([(await act(o, "start", x)).status, (await act(o, "refund", x)).status]).toEqual([409, 409]);
  });
  test("not started yet it can be sent back, and then not be started", async () => {
    const o = await open(), x = await o.bought("day");
    expect((await act(o, "refund", x)).status).toBe(200);
    expect((await act(o, "start", x)).status).toBe(409);
  });
  test("next to 30 days: added to their end, and those are not started by hand", async () => {
    const o = await open(), m = await o.bought(), x = await o.bought("day");
    expect((await act(o, "start", m)).status).toBe(409);
    near((await o.page()).until, Date.now() + 30 * DAY);
    near(((await (await act(o, "start", x)).json()) as ProPage).until, Date.now() + 31 * DAY);
  });
});

describe("having it", () => {
  test("its own limits hold, for a token too; whoever used up a day without it hears what Pro gives", async () => {
    const { s, mei, boss, bought } = await open();
    const { rules } = await boss.json<AdminLimits>("/api/admin/limits"), read = () => mei.ask("/api/today");
    expect((await boss.ask("/api/admin/limits", { body: { on: true, features: { ...rules.features, today: { visitor: 1, member: 1, pro: 3 } } } })).status).toBe(200);
    await read();
    const over = await read(), b = (await over.json()) as DayOver;
    expect([over.status, b.member, b.pro]).toEqual([429, null, { limit: 3 }]);
    await bought();
    const { token } = await mei.json<{ token: string }>("/api/account/token", { body: { name: "t" } });
    expect((await read()).status).toBe(200);
    expect((await s.browser().ask("/api/today", { headers: { Authorization: `Bearer ${token}` } })).status).toBe(200);
    const last = await read();
    expect([last.status, ((await last.json()) as DayOver).pro]).toEqual([429, null]);
    const u = await mei.json<UsesToday>("/api/account/uses");
    expect([u.pro, u.features.find((f) => f.id === "today")]).toEqual([true, { id: "today", used: 3, limit: 3, most: null }]);
  });
  test("used up in an AI app: only with Pro the answer says where to ask for more", async () => {
    const { mei, boss, bought } = await open(), { rules } = await boss.json<AdminLimits>("/api/admin/limits");
    await boss.ask("/api/admin/limits", { body: { on: true, features: { ...rules.features, mcp: { visitor: 1, member: 1, pro: 2 } } } });
    const call = async () => ((await mei.json("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_days", arguments: {} } } })) as { result: { content: { text: string }[] } }).result.content[0].text;
    await call();
    expect(await call()).toBe("That was all for today: 1 a day. It starts again at 00:00 UTC.");
    await bought();
    await call();
    expect(await call()).toBe("That was all for today: 2 a day. It starts again at 00:00 UTC. Not enough? Write to support@nichedawn.com and say how many you need.");
  });
  test("no sponsors", async () => {
    const { s, boss, mei, bought } = await open(), { SPONSOR } = await import("../src/config");
    await boss.ask("/api/admin/sponsor-prices", { body: { ...SPONSOR.first, on: true } });
    const today = new Date().toISOString().slice(0, 10);
    s.rows("INSERT INTO sponsorships (id, at, email, lang, places, start, ends, price, name, line, url, logo, state, since) VALUES ('x', 0, 'a@x.test', 'en', 'rail', ?, ?, 29, 'Lab', 'A line', 'https://lab.test', 'l', 'paid', 0)", today, today);
    expect((await mei.json<SponsorsNow>("/api/sponsor")).shown.rail).toMatchObject({ name: "Lab" });
    await bought();
    expect(await mei.json<SponsorsNow>("/api/sponsor")).toEqual({ shown: {} });
  });
  test("the money back: asked for in the first days, Pro ends at once, and Stripe marks the order", async () => {
    const { s, mei, boss, bought, hook } = await open(), x = await bought(), ask = () => mei.ask("/api/account/pro-refund", { body: { id: x.client_reference_id } });
    await hook("charge.refunded", { payment_intent: x.payment_intent, refunded: false }); // a part of it
    const p = (await (await ask()).json()) as ProPage;
    expect([p.until, p.orders[0].state]).toEqual([null, "asked"]);
    expect((await ask()).status).toBe(409);
    expect((await boss.json<AdminHome>("/api/admin/home")).waiting.pro).toBe(1);
    await hook("charge.refunded", { payment_intent: x.payment_intent, refunded: true });
    expect(s.rows("SELECT state FROM pro_orders")).toEqual([{ state: "refunded" }]);
    // a message that comes again does not bring it back
    await hook("checkout.session.completed", x);
    expect(s.rows("SELECT state FROM pro_orders")).toEqual([{ state: "refunded" }]);
    const y = await bought();
    s.rows("UPDATE pro_orders SET paid = paid - ? WHERE id = ?", String((PRO.refundDays + 1) * DAY), y.client_reference_id);
    expect((await mei.ask("/api/account/pro-refund", { body: { id: y.client_reference_id } })).status).toBe(409);
  });
  test("the account deleted: the payment stays, without whose it was", async () => {
    const { s, mei, bought } = await open();
    await bought();
    expect((await mei.ask("/api/account/delete", { body: {} })).status).toBe(200);
    expect(s.rows("SELECT user_id, state FROM pro_orders")).toEqual([{ user_id: null, state: "paid" }]);
  });
});

test("the page with the prices: both languages, the numbers of the moment, no script needed", async () => {
  const { s, boss } = await open(), out = s.browser();
  await boss.ask("/api/admin/pro-sale", { body: { on: true, credits: 33, day: 7, month: 66, year: 600, sub: SUB, pack } });
  const en = await (await out.ask("/pricing")).text(), zh = await (await out.ask("/pricing/zh")).text();
  for (const t of [en, zh]) {
    for (const part of ["¥7<", "¥66", "¥600", "/app/account?pay=yuan&amp;plan=day#pro", "support@nichedawn.com", "commerce"]) expect(t).toContain(part);
    expect(t).not.toMatch(/\{\{|<!--pricing|undefined|·|→/);
  }
  expect(en).toContain("Instant checks");
  expect(zh).toContain("即时查词");
  expect(zh).not.toMatch(/<td>[A-Za-z ]+<\/td>/);
});

describe("a subscription", () => {
  const secs = (ms: number) => Math.floor(ms / 1000);
  /** Mei has subscribed by the month, and Stripe has said so. */
  async function subscribed(plan = "month") {
    const o = await open(true);
    expect((await o.boss.ask("/api/admin/pro-sale", { body: { ...PRO.first, on: true, sub: { ...SUB, on: true } } })).status).toBe(200);
    const go = (who = o.mei) => who.ask("/api/account/pro-subscribe", { body: { plan, lang: "en" } });
    const start = async () => {
      expect((await go()).status).toBe(200);
      const x = [...o.sessions.values()].at(-1)!, id = `sub_${o.subs.size}`;
      const sub: Subscription = { id, status: "active", customer: `cus_${id}`, metadata: { order: x.client_reference_id }, cancel_at_period_end: false, cancel_at: null, ended_at: null, items: { data: [{ current_period_start: secs(Date.now()), current_period_end: secs(Date.now() + 30 * DAY) }] } };
      o.subs.set(id, sub);
      Object.assign(x, { status: "complete", payment_status: "paid", subscription: id });
      return { x, sub, id: x.client_reference_id };
    };
    const told = (type: string, object: object) => o.hook(type, object);
    const act = (what: string, id: string, who = o.mei) => who.ask(`/api/account/pro-${what}`, { body: { id } });
    return { ...o, go, start, told, act };
  }
  /** Moves a subscription into its next period. */
  const next = (s: Subscription, status = "active") => Object.assign(s, { status, items: { data: [{ current_period_start: secs(Date.now()), current_period_end: secs(Date.now() + 60 * DAY) }] } });

  test("Stripe sells it in dollars with the taxes inside, and it gives Pro once paid", async () => {
    const o = await subscribed(), { x, id } = await o.start(), form = Object.fromEntries(o.forms.at(-1)!.form);
    expect(form).toMatchObject({ mode: "subscription", "managed_payments[enabled]": "true", "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": "900", "line_items[0][price_data][recurring][interval]": "month", "line_items[0][price_data][tax_behavior]": "inclusive", "subscription_data[metadata][order]": id });
    // Managed Payments refuses these
    for (const k of Object.keys(form)) expect(k).not.toMatch(/custom_text|payment_method_types|adaptive_pricing/);
    expect((await o.page()).until).toBeNull();
    await o.told("checkout.session.completed", x);
    await o.told("checkout.session.completed", x);
    const p = await o.page();
    near(p.until, Date.now() + 30 * DAY);
    expect(p.subs).toMatchObject([{ id, plan: "month", price: 9, state: "active", renews: true }]);
    expect((await o.mei.json<Me>("/api/me")).user!.pro).not.toBeNull();
    expect(await o.boss.json<AdminPro>("/api/admin/pro")).toMatchObject({ active: 1, subs: [{ email: "mei@x.test", price: 9, stripe: "https://dashboard.stripe.com/test/subscriptions/sub_0" }] });
    // nothing is paid twice
    expect([(await o.go()).status, (await o.mei.ask("/api/account/pro-buy", { body: { plan: "month" } })).status]).toEqual([409, 409]);
  });
  test("coming back settles it without the message", async () => {
    const o = await subscribed(), { id } = await o.start();
    near(((await (await o.act("check", id)).json()) as ProPage).until, Date.now() + 30 * DAY);
  });
  test("it is renewed, a failed payment leaves some days, and paying after all puts it right", async () => {
    const o = await subscribed(), { x, sub } = await o.start();
    await o.told("checkout.session.completed", x);
    await o.told("customer.subscription.updated", next(sub));
    near((await o.page()).until, Date.now() + 60 * DAY);
    await o.told("customer.subscription.updated", next(sub, "past_due"));
    const late = await o.page();
    expect(late.subs[0].state).toBe("late");
    near(late.until, Date.now() + PRO.lateDays * DAY);
    await o.told("customer.subscription.updated", next(sub));
    near((await o.page()).until, Date.now() + 60 * DAY);
    await o.told("customer.subscription.deleted", Object.assign(sub, { status: "canceled", ended_at: secs(Date.now()) - 1 }));
    expect([(await o.page()).until, (await o.page()).subs[0].state]).toEqual([null, "ended"]);
  });
  test("an old message says nothing against what Stripe has now", async () => {
    const o = await subscribed(), { x, sub } = await o.start();
    await o.told("checkout.session.completed", x);
    await o.told("customer.subscription.updated", { ...sub, status: "canceled" });
    expect((await o.page()).subs[0].state).toBe("active");
  });
  test("cancelled it runs to its end, for its owner only", async () => {
    const o = await subscribed(), { x, id } = await o.start();
    await o.told("checkout.session.completed", x);
    expect((await o.act("cancel", id, o.boss)).status).toBe(409);
    const p = (await (await o.act("cancel", id)).json()) as ProPage;
    expect(p.subs[0]).toMatchObject({ state: "active", renews: false });
    near(p.until, Date.now() + 30 * DAY);
    expect((await o.act("cancel", id)).status).toBe(409);
    // days are left: a second one would be paid for them again
    expect((await o.go()).status).toBe(409);
  });
  test("the money back in the first days: it ends at once, also at Stripe, and the message about the money marks it", async () => {
    const o = await subscribed(), { x, sub, id } = await o.start();
    await o.told("checkout.session.completed", x);
    const p = (await (await o.act("back", id)).json()) as ProPage;
    expect([p.until, p.subs[0].state, sub.status]).toEqual([null, "asked", "canceled"]);
    await o.told("customer.subscription.deleted", sub);
    expect((await o.boss.json<AdminHome>("/api/admin/home")).waiting.pro).toBe(1);
    // to the customer, whose page lists the payment: the page of the subscription only says that it ended
    expect((await o.boss.json<AdminPro>("/api/admin/pro")).subs[0].stripe).toBe(`https://dashboard.stripe.com/test/customers/${sub.customer}`);
    await o.told("charge.refunded", { payment_intent: "pi_9", customer: sub.customer, refunded: true });
    expect((await o.page()).subs[0].state).toBe("refunded");
    await o.boss.ask("/api/admin/limits", { body: { on: true, features: LIMITS.first } });
    const used = await o.start();
    await o.told("checkout.session.completed", used.x);
    o.s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, 'check', 50)", o.id(), new Date().toISOString().slice(0, 10));
    expect((await o.page()).subs.find((s) => s.id === used.id)).toMatchObject({ state: "active", back: null, used: true });
    expect([(await o.act("back", used.id)).status, used.sub.status]).toEqual([409, "active"]);
    o.s.rows("DELETE FROM feature_uses");
    expect((await o.act("back", used.id)).status).toBe(200);
    const again = await o.start();
    await o.told("checkout.session.completed", again.x);
    o.s.rows("UPDATE pro_subs SET paid = paid - ? WHERE id = ?", String((PRO.refundDays + 1) * DAY), again.id);
    expect((await o.act("back", again.id)).status).toBe(409);
  });
  test("an administrator can mark the money as sent when the message did not find it", async () => {
    const o = await subscribed(), { x, id } = await o.start();
    await o.told("checkout.session.completed", x);
    await o.act("back", id);
    expect((await o.boss.json<AdminPro>("/api/admin/pro-done", { body: { id } })).subs[0].state).toBe("refunded");
  });
  test("Stripe not answering: nothing is lost, and the message comes again", async () => {
    const o = await subscribed(), { x, sub, id } = await o.start();
    o.stripe.down = true;
    await expect(o.told("checkout.session.completed", x)).rejects.toThrow();
    o.stripe.down = false;
    await o.told("checkout.session.completed", x);
    o.stripe.down = true;
    expect([(await o.act("cancel", id)).status, (await o.act("back", id)).status]).toEqual([502, 502]);
    expect((await o.page()).subs[0]).toMatchObject({ state: "active", renews: true });
    // the account stays as long as it would go on being paid
    expect((await o.mei.ask("/api/account/delete", { body: {} })).status).toBe(502);
    expect(o.id()).toBeTruthy();
    o.stripe.down = false;
    expect((await o.mei.ask("/api/account/delete", { body: {} })).status).toBe(200);
    expect(sub.status).toBe("canceled");
    expect(o.s.rows("SELECT user_id, state FROM pro_subs")).toEqual([{ user_id: null, state: "ended" }]);
  });
  test("banned, nobody goes on paying", async () => {
    const o = await subscribed(), { x, sub } = await o.start();
    await o.told("checkout.session.completed", x);
    expect((await o.boss.ask("/api/admin/user-ban", { body: { id: o.id() } })).status).toBe(200);
    expect(sub.status).toBe("canceled");
  });
  test("a key that may not read subscriptions is found out before an administrator pays", async () => {
    const o = await subscribed();
    o.stripe.noSubs = true;
    const r = await o.go(o.boss);
    expect([r.status, ((await r.json()) as { error: string }).error]).toEqual([502, expect.stringContaining("required permissions")]);
    expect(o.sessions.size).toBe(0);
  });
  test("the daily run reads one whose end has passed, and finds a payment nobody told us of", async () => {
    const o = await subscribed(), { x, sub } = await o.start(), quiet = async () => {};
    await sweepSubs(o.s.env, quiet, Date.now() + 3 * 3600_000);
    expect((await o.page()).subs[0].state).toBe("active");
    await o.told("checkout.session.completed", x);
    next(sub);
    await sweepSubs(o.s.env, quiet, Date.now() + 31 * DAY);
    near((await o.page()).until, Date.now() + 60 * DAY);
  });
  test("a single day by card: sold once by Managed Payments, started by hand, sent back before that", async () => {
    const o = await subscribed(), buy = (plan: string) => o.mei.ask("/api/account/pro-buy", { body: { plan, lang: "en", pay: "usd" } });
    expect((await buy("month")).status).toBe(400);
    expect((await buy("day")).status).toBe(200);
    const x = [...o.sessions.values()].at(-1)!, form = Object.fromEntries(o.forms.at(-1)!.form), id = x.client_reference_id;
    expect(form).toMatchObject({ mode: "payment", "managed_payments[enabled]": "true", "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": "100", "line_items[0][price_data][tax_behavior]": "inclusive", "line_items[0][price_data][product_data][tax_code]": PRO.taxCode });
    for (const k of Object.keys(form)) expect(k).not.toMatch(/custom_text|payment_method|adaptive_pricing/);
    o.pay(x);
    // the same number in yuan is not the price
    await o.told("checkout.session.completed", { ...x, currency: "cny" });
    expect((await o.page()).orders).toEqual([]);
    await o.told("checkout.session.completed", x);
    expect((await o.page()).orders).toMatchObject([{ id, plan: "day", price: 1, currency: "usd", starts: null }]);
    expect((await o.boss.json<AdminPro>("/api/admin/pro")).orders).toMatchObject([{ price: 1, currency: "usd" }]);
    near(((await (await o.act("start", id)).json()) as ProPage).until, Date.now() + DAY);
    expect((await o.act("refund", id)).status).toBe(409);
    expect((await buy("day")).status).toBe(200);
    const y = o.pay([...o.sessions.values()].at(-1)!);
    await o.told("checkout.session.completed", y);
    expect((await o.act("refund", y.client_reference_id)).status).toBe(200);
    await o.told("charge.refunded", { payment_intent: y.payment_intent, customer: "cus_1", refunded: true });
    expect((await o.page()).orders.find((r) => r.id === y.client_reference_id)!.state).toBe("refunded");
  });
  test("prices saved before there was a day by card keep, and it starts with its first one", async () => {
    const o = await subscribed();
    o.s.rows("UPDATE settings SET value = ? WHERE key = 'pro'", JSON.stringify({ on: false, day: 5, month: 60, year: 528, sub: { on: true, month: 12, year: 99 } }));
    expect((await o.page()).offer!.sub).toEqual({ credits: 5, day: PRO.first.sub.day, month: 12, year: 99, off: ["credits"], open: true });
  });
  test("the links to the prices come and go with the switch", async () => {
    const o = await open(false), out = o.s.browser(), set = (yuan: boolean, usd: boolean) => o.boss.ask("/api/admin/pro-sale", { body: { ...PRO.first, on: yuan, sub: { ...SUB, on: usd } } });
    const selling = async () => (await out.json<Me>("/api/me")).selling, seen = () => isSelling(o.s.env);
    expect([await selling(), await seen()]).toEqual([false, false]);
    for (const [yuan, usd] of [[true, false], [false, true], [false, false]]) {
      await set(yuan, usd);
      expect([await selling(), await seen()]).toEqual([yuan || usd, yuan || usd]);
    }
    const landing = await Bun.file("web/landing/index.html").text(), bar = (t: string) => /<nav class="lpnav"[\s\S]*?<\/nav>/.exec(t)![0];
    const files = { ...frames, map: sitemap([], []), llms: llmsText([], [], []) };
    for (const [f, t] of Object.entries(files)) {
      const zh = f === "zh.txt" ? "/pricing/zh" : "/pricing", shut = withSelling(t, false), shown = withSelling(t, true);
      expect([f, shut.includes("selling"), shown.includes("selling")]).toEqual([f, false, false]);
      if (f === "map") { expect(shut).not.toContain("/pricing"); expect(shown).toContain("/pricing/zh</loc>"); }
      else if (f === "llms") { expect(shut).not.toContain("/pricing"); expect(shown).toContain("/pricing)"); }
      else { expect(bar(shut)).not.toContain("#pricing"); expect(bar(shown)).toContain(`href="/${f === "zh.txt" ? "zh" : ""}#pricing" aria-current="true"`); expect(shut).not.toContain(`<li><a href="${zh}">`); expect(shown).toContain(`<li><a href="${zh}">${f === "zh.txt" ? "价格" : "Pricing"}</a></li>`); }
    }
    expect(toZh(landing)).toContain(onlySelling('<li><a href="/pricing/zh">价格</a></li>'));
  });
  test("each way is opened by itself, and the page shows one at a time", async () => {
    const o = await subscribed(), out = o.s.browser(), read = async (at: string) => (await out.ask(at)).text();
    const [en, zh, enYuan, zhCard] = [await read("/pricing"), await read("/pricing/zh"), await read("/pricing?pay=yuan"), await read("/pricing/zh?pay=usd")];
    for (const t of [en, zhCard]) { expect(t).toContain("$9<"); expect(t).toContain("$79<"); expect(t).not.toContain("¥60"); for (const plan of ["day", "month", "year"]) expect(t).toContain(`/app/account?pay=usd&amp;plan=${plan}#pro`); }
    for (const t of [zh, enYuan]) { expect(t).toContain("¥60<"); expect(t).not.toContain("$79"); }
    for (const t of [en, zh, enYuan, zhCard]) expect(t).not.toMatch(/undefined|NaN|·|→/);
    // a tile for a day and one for a month or a year, which begins with the year: with what twelve months cost struck through and what it saves; and a link to the other way to pay
    for (const t of [en, zh, enYuan, zhCard]) expect([t.match(/class="prcol\b/g)!.length, t.match(/class="btn cta big"/g)!.length, t.includes("−27%"), t.match(/value="year" checked/g)!.length]).toEqual([2, 2, true, 1]);
    expect([/<s>.*?\$108<\/s>/.test(en), /<s>.*?¥720<\/s>/.test(zh), en.includes("$6.58 a month, $29 saved a year"), zh.includes("相当于每月 ¥44，一年省 ¥192")]).toEqual([true, true, true, true]);
    expect([en.includes('href="?pay=yuan"'), zh.includes('href="?pay=usd"')]).toEqual([true, true]);
    await o.boss.ask("/api/admin/pro-sale", { body: { ...PRO.first, on: false, sub: { ...SUB, on: true } } });
    expect((await o.page()).offer).toEqual({ once: null, sub: { credits: 5, day: 1, month: 9, year: 79, off: ["credits"], open: true }, pack });
    expect(await read("/pricing/zh")).toContain("$79<");
    expect((await o.mei.ask("/api/account/pro-buy", { body: { plan: "day" } })).status).toBe(404);
  });
  test("every limit on the page is the one of the admin page", async () => {
    const o = await subscribed(), out = o.s.browser(), { rules } = await o.boss.json<AdminLimits>("/api/admin/limits");
    const save = (holds: object | null | undefined, features = rules.features) => o.boss.ask("/api/admin/limits", { body: { on: true, features, holds, caps: { ...LIMITS.caps, check: 90_000, download: 90_000 } } });
    const n = (i: number) => ({ visitor: 100 + i, member: 1000 + i, pro: 2000 + i }), all = Object.fromEntries(FEATURES.map((f, i) => [f, n(i)])) as typeof rules.features;
    expect((await save({ pro: 77 }, all)).status).toBe(200);
    const rows = async (at: string) => [...(await (await out.ask(at)).text()).matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td>/g)].map((m) => m.slice(1));
    const seen = await rows("/pricing");
    expect(seen.slice(0, FEATURES.length)).toEqual(FEATURES.map((f, i) => [FEATURE[f], (100 + i).toLocaleString("en-US"), (1000 + i).toLocaleString("en-US"), (2000 + i).toLocaleString("en-US")]));
    expect(seen[FEATURES.length].slice(1)).toEqual(["–", "–", LIMITS.caps.terms.pro.toLocaleString("en-US")]);
    expect(seen[FEATURES.length + 1].slice(1)).toEqual(["–", "–", LIMITS.caps.rows.pro.toLocaleString("en-US")]);
    expect(seen[FEATURES.length + 2].slice(1)).toEqual(["–", "–", LIMITS.caps.month.pro.toLocaleString("en-US")]);
    expect(seen[FEATURES.length + 3]).toEqual(["Extensions on My extensions", "77", "–", "77"]);
    // the same number for both is still a limit; what is closed for both is not offered
    expect((await save(undefined, { ...all, check: { visitor: 4, member: 4, pro: 4 }, mcp: { visitor: 0, member: 0, pro: 0 } })).status).toBe(200);
    const next = await rows("/pricing");
    expect([next.find((r) => r[0] === FEATURE.check), next.some((r) => r[0] === FEATURE.mcp), next.at(-1)]).toEqual([[FEATURE.check, "4", "4", "4"], false, ["Extensions on My extensions", "77", "–", "77"]]);
    for (const holds of [{ pro: 0 }, {}, { pro: MINE.most + 1 }, null]) expect((await save(holds)).status).toBe(400);
  });
  test("a length that is taken off sale is not on the page and cannot be bought", async () => {
    const o = await subscribed(), out = o.s.browser(), set = (off: string[], subOff: string[]) => o.boss.ask("/api/admin/pro-sale", { body: { ...PRO.first, on: true, off, sub: { ...SUB, on: true, off: subOff } } });
    expect((await set(["day", "month", "year"], [])).status).toBe(400);
    expect((await set(["day"], ["month", "nonsense"])).status).toBe(200);
    expect((await o.page()).offer).toEqual({ once: { credits: 33, day: 5, month: 60, year: 528, off: ["credits", "day"], open: true }, sub: { credits: 5, day: 1, month: 9, year: 79, off: ["credits", "month"], open: true }, pack });
    const [en, zh] = [await (await out.ask("/pricing")).text(), await (await out.ask("/pricing/zh")).text()];
    expect([en, zh].map((t) => t.match(/plan=\w+/g))).toEqual([["plan=day", "plan=year"], ["plan=month", "plan=year"]]);
    expect([zh.includes("买 1 天"), en.includes("A single day</dt>")]).toEqual([false, true]);
    expect((await o.mei.ask("/api/account/pro-buy", { body: { plan: "day" } })).status).toBe(404);
    expect((await o.mei.ask("/api/account/pro-subscribe", { body: { plan: "month" } })).status).toBe(404);
  });
  test("the landing page has the prices while Pro is sold, in both languages where both are read", () => {
    const at = "a\n<!--pricing-->\nb", offer = { once: { credits: 33, day: 5, month: 60, year: 528, ...NOT, open: true }, sub: { credits: 5, day: 1, month: 9, year: 100, ...NOT, open: true }, pack }, rules = { on: true, features: LIMITS.first };
    expect(landingPrices(at, "en", null, null)).toBe("a\n\nb");
    const [en, zh] = [landingPrices(at, "en", offer, rules, { days: 7 }), landingPrices(at, "zh", offer, rules, { days: 7 })];
    expect([en, zh].map((t) => [t.match(/id="pricing"/g)!.length, t.match(/class="prcol\b/g)!.length])).toEqual([[1, 6], [1, 3]]);
    // each language has its own switch, and there is none for one length alone
    expect([...new Set(en.match(/name="pr-\w+"/g))]).toEqual(['name="pr-en"', 'name="pr-zh"']);
    expect([en.includes('href="/pricing"'), en.includes('href="/pricing?pay=yuan"'), zh.includes('href="/pricing/zh?pay=usd"'), zh.includes("$9<")]).toEqual([true, true, true, false]);
    // a column for each length that is sold; a year is not held against single months nobody can buy
    const some = (off: ("day" | "month" | "year")[]) => landingPrices(at, "zh", { once: { ...offer.once, off: [...off, "credits"] }, sub: null, pack }, rules, { days: 7 });
    expect([some(["day"]), some(["month"]), some(["month", "year"])].map((t) => [t.match(/class="prcol\b/g)!.length, t.includes("prpick"), t.includes("<s>"), t.match(/plan=\w+/g)])).toEqual([[2, true, true, ["plan=month", "plan=year"]], [3, false, false, ["plan=day", "plan=year"]], [2, false, false, ["plan=day"]]]);
    // credits are a tile of their own, second, while they are sold: one pack, and what a use of the features named beside takes
    const sells = { ...offer, once: { ...offer.once, off: [] }, sub: { ...offer.sub, off: [] } }, tile = landingPrices(at, "zh", sells, rules, { days: 7 }).split(/class="prcol\b/)[2]!;
    expect(landingPrices(at, "zh", sells, rules, { days: 7 }).match(/class="prcol\b/g)).toHaveLength(4);
    expect([tile.includes("¥33</b><span>每 200 点"), tile.includes("180 天内有效"), tile.includes('href="/app/account?pay=yuan#credits"'), tile.includes("<span>即时查词</span><b>每次 3 点</b>"), tile.includes("prtop")]).toEqual([true, true, true, true, false]);
    // then Pro is not the only way on after the trial, and only then
    const after = (o: typeof offer) => landingPrices(at, "zh", o, rules, { days: 7 }).match(/之后需要 Pro( 或点数)?/g);
    expect([after(sells), after({ ...sells, once: { ...sells.once, off: ["credits"] }, sub: { ...sells.sub, off: ["credits"] } })]).toEqual([["之后需要 Pro 或点数", "之后需要 Pro 或点数"], ["之后需要 Pro", "之后需要 Pro"]]);
    // a year that saves too little for a whole percent has nothing struck through
    const dear = landingPrices(at, "zh", { once: { ...offer.once, year: 720 }, sub: null, pack }, rules);
    expect([dear.includes("<s>"), dear.includes("%"), dear.includes("?pay=usd")]).toEqual([false, false, false]);
    for (const t of [en, zh, dear]) expect(t).not.toMatch(/undefined|NaN|·|→/);
  });
  test("without a key the staging site shows what its admin page says, the real one nothing", async () => {
    const { s } = await open(false), env = { ...s.env, STRIPE_SECRET_KEY: undefined };
    expect(await openOffer(env)).toBeNull();
    const seen = () => openOffer({ ...env, ACCOUNTS: { ...env.ACCOUNTS! }, STAGE: "staging" }), save = (v: object) => s.rows("INSERT OR REPLACE INTO settings (key, value, at) VALUES ('pro', ?, 0)", JSON.stringify(v));
    // nothing opened yet: both ways, to look at
    s.rows("DELETE FROM settings WHERE key = 'pro'");
    expect(await seen()).toMatchObject({ once: { year: PRO.first.year }, sub: { year: PRO.first.sub.year } });
    save({ ...PRO.first, on: false, sub: { ...PRO.first.sub, day: 2, on: true, off: ["month"] }, pack });
    expect(await seen()).toMatchObject({ once: null, sub: { day: 2, off: ["month", "credits"].sort() } });
  });
});
