// Pro from the order to the last day, through the Worker. Stripe is answered here: no network.
import { describe, expect, test } from "bun:test";
import { PRO } from "../src/config";
import type { AdminHome, AdminLimits, AdminPro, AdminUserPage, DayOver, Me, ProPage, SponsorsNow, UsesToday } from "../src/me";
import { pricingFiles, yearSaves } from "../src/pricing";
import { daysOf, readSale, signedByStripe, sweepPro } from "../src/pro";
import { site } from "./help/site";

const DAY = 86400_000, HOOK = "whsec_test", KEYS = { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: HOOK };
const frames = pricingFiles(await Bun.file("web/blog/index.html").text(), await Bun.file("web/landing/index.html").text());

const sign = async (body: string, secret = HOOK, t = Math.floor(Date.now() / 1000)) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)));
  return `t=${t},v1=${"0".repeat(64)},v1=${[...mac].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
};

type Session = { id: string; url: string; client_reference_id: string; status: string; payment_status: string; amount_total: number; currency: string; payment_intent: string | null };

/** A site with Stripe behind it, its administrator, and Mei, who wants Pro. */
async function open(on = true, keys: object = KEYS) {
  const files = (r: Request) => frames[new URL(r.url).pathname.replace("/pricing/", "")];
  const s = site({ LOGIN: "on", ...keys }), assets = s.env.ASSETS.fetch.bind(s.env.ASSETS);
  s.env.ASSETS = { fetch: async (r: Request) => (files(r) ? new Response(files(r), { headers: { "Content-Type": "text/plain" } }) : assets(r)) } as unknown as Fetcher;
  const sessions = new Map<string, Session>(), forms: { form: URLSearchParams; headers: Headers }[] = [], stripe = { down: false };
  const others = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    const url = String(i instanceof Request ? i.url : i);
    if (!url.startsWith("https://api.stripe.com/")) return others(i, init);
    if (stripe.down) return Response.json({ error: { message: "no" } }, { status: 500 });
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
  return { s, boss, mei, sessions, forms, stripe, hook, buy, pay, page, id, bought: async (plan = "month") => { const x = pay(await buy(plan)); await hook("checkout.session.completed", x); return x; } };
}
const near = (a: number | null, b: number) => expect(Math.abs(a! - b)).toBeLessThan(60_000);

describe("the days", () => {
  test("one order after the other, and a gap is not filled", () => {
    const d = daysOf([{ id: "b", days: 365, paid: 10 * DAY }, { id: "a", days: 30, paid: 0 }, { id: "c", days: 30, paid: 1000 * DAY }]);
    expect([d.get("a"), d.get("b"), d.get("c")]).toEqual([{ starts: 0, ends: 30 * DAY }, { starts: 30 * DAY, ends: 395 * DAY }, { starts: 1000 * DAY, ends: 1030 * DAY }]);
  });
  test("prices are whole yuan, and what a year saves is worked out from them", () => {
    expect(readSale({ on: true, day: 5, month: 60, year: 528 })).toEqual({ on: true, day: 5, month: 60, year: 528 });
    for (const month of [0, -1, 1.5, "60", null]) expect(readSale({ on: true, day: 5, month, year: 528 })).toContain("whole yuan");
    expect(readSale({ on: true, month: 60, year: 528 })).toContain("whole yuan");
    expect([yearSaves(PRO.first), yearSaves({ on: true, day: 5, month: 10, year: 200 })]).toEqual([27, 0]);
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
    expect(await page()).toEqual({ until: null, sale: null, trial: false, orders: [] });
    expect((await mei.ask("/api/account/pro-buy", { body: { plan: "month" } })).status).toBe(404);
    expect([(await mei.ask("/pricing")).status, (await s.browser().ask("/pricing/zh")).status, (await boss.ask("/pricing")).status]).toEqual([404, 404, 200]);
    expect((await boss.ask("/pricing")).headers.get("X-Robots-Tag")).toBe("noindex");
    expect([(await mei.json<Me>("/api/me")).sold, (await boss.json<Me>("/api/me")).sold]).toEqual([false, true]);
    expect((await page(boss)).trial).toBe(true);
  });
  test("it cannot be opened without the keys, and nothing is sold without them", async () => {
    const { boss, page, hook } = await open(false, {});
    expect((await boss.ask("/api/admin/pro-sale", { body: { ...PRO.first, on: true } })).status).toBe(409);
    expect((await page(boss)).sale).toBeNull();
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
  test("its own limits hold, for a token too; whoever used up a login's hears what Pro gives", async () => {
    const { s, mei, boss, bought } = await open();
    const { rules } = await boss.json<AdminLimits>("/api/admin/limits"), read = () => mei.ask("/data/today.json");
    expect((await boss.ask("/api/admin/limits", { body: { on: true, features: { ...rules.features, today: { visitor: 0, member: 1, pro: 3 } } } })).status).toBe(200);
    await read();
    const over = await read(), b = (await over.json()) as DayOver;
    expect([over.status, b.member, b.pro]).toEqual([429, null, { limit: 3 }]);
    await bought();
    const { token } = await mei.json<{ token: string }>("/api/account/token", { body: { name: "t" } });
    expect((await read()).status).toBe(200);
    expect((await s.browser().ask("/data/today.json", { headers: { Authorization: `Bearer ${token}` } })).status).toBe(200);
    const last = await read();
    expect([last.status, ((await last.json()) as DayOver).pro]).toEqual([429, null]);
    const u = await mei.json<UsesToday>("/api/account/uses");
    expect([u.pro, u.features.find((f) => f.id === "today")]).toEqual([true, { id: "today", used: 3, limit: 3 }]);
  });
  test("no sponsors", async () => {
    const { boss, mei, bought } = await open(), { SPONSOR } = await import("../src/config");
    await boss.ask("/api/admin/sponsor-prices", { body: { ...SPONSOR.first, on: true } });
    expect((await mei.json<SponsorsNow>("/api/sponsor")).offer).toBe(true);
    await bought();
    expect(await mei.json<SponsorsNow>("/api/sponsor")).toEqual({ shown: {}, offer: false });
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
  await boss.ask("/api/admin/pro-sale", { body: { on: true, day: 7, month: 66, year: 600 } });
  const en = await (await out.ask("/pricing")).text(), zh = await (await out.ask("/pricing/zh")).text();
  for (const t of [en, zh]) {
    for (const part of ["¥7<", "¥66", "¥600", "/app/account#pro", "support@nichedawn.com", "commerce"]) expect(t).toContain(part);
    expect(t).not.toMatch(/\{\{|<!--pricing|undefined|·|→/);
  }
  expect(en).toContain("Instant checks");
  expect(zh).toContain("即时查词");
  expect(zh).not.toMatch(/<td>[A-Za-z ]+<\/td>/);
});
