// Credits from the payment to the last one, through the Worker. Stripe is answered here: no network.
import { describe, expect, test } from "bun:test";
import { CREDITS, DAYS_LEFT_OPEN, LIMITS, PRO } from "../src/config";
import { creditsLeft, giveBack, takeCredits, type PaidUse } from "../src/credits";
import { FEATURES, TOOL_OF } from "../src/features";
import type { AdminHome, AdminPro, AdminUserPage, DayOver, Feature, Me, ProPage, ProSale, UsesToday } from "../src/me";
import { offerFor, openOffer, soldNow, sweepPro, withDays } from "../src/pro";
import { byLeft, creditsAt } from "../web/lib/uses";
import { pricingFiles } from "../src/pricing";
import { noTrial, site } from "./help/site";

const frames = pricingFiles(await Bun.file("web/blog/index.html").text(), await Bun.file("web/landing/index.html").text());
const DAY = 86400_000, HOOK = "whsec_test", OPEN: ProSale = { ...PRO.first, on: true, sub: { ...PRO.first.sub, on: true }, pack: { ...PRO.first.pack, on: true } };
const sign = async (body: string) => {
  const t = Math.floor(Date.now() / 1000), key = await crypto.subtle.importKey("raw", new TextEncoder().encode(HOOK), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `t=${t},v1=${[...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)))].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
};
interface Session { id: string; url: string; client_reference_id: string; status: string; payment_status: string; amount_total: number; currency: string; payment_intent: string | null }

/** Credits are sold both ways, the limits hold, and Mei has no Pro and no trial, with one read of Today a day. */
async function open(sale: ProSale = OPEN) {
  const s = noTrial(site({ LOGIN: "on", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: HOOK })), sessions: Session[] = [], forms: Record<string, string>[] = [], others = globalThis.fetch, assets = s.env.ASSETS.fetch.bind(s.env.ASSETS);
  s.env.ASSETS = { fetch: async (r: Request) => { const f = frames[new URL(r.url).pathname.replace("/pricing/", "")]; return f ? new Response(f) : assets(r); } } as unknown as Fetcher;
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    const url = String(i instanceof Request ? i.url : i);
    if (!url.startsWith("https://api.stripe.com/")) return others(i, init);
    const id = url.split("/sessions/")[1];
    if (id) return Response.json(sessions.find((x) => x.id === id));
    const form = Object.fromEntries(new URLSearchParams(String(init!.body)));
    forms.push(form);
    sessions.push({ id: `cs_${sessions.length}`, url: "https://checkout.stripe.com/c", client_reference_id: form.client_reference_id, status: "open", payment_status: "unpaid", amount_total: Number(form["line_items[0][price_data][unit_amount]"]), currency: form["line_items[0][price_data][currency]"], payment_intent: null });
    return Response.json(sessions.at(-1));
  }) as typeof fetch;
  const boss = s.browser(), mei = s.browser();
  await boss.byCode("boss@x.test");
  await mei.byCode("mei@x.test");
  expect((await boss.ask("/api/admin/pro-sale", { body: sale })).status).toBe(200);
  expect((await boss.ask("/api/admin/limits", { body: { on: true, features: { ...LIMITS.first, today: { visitor: 1, member: 1, pro: 2 } } } })).status).toBe(200);
  const hook = async (type: string, object: object) => { const body = { id: "evt", type, data: { object } }; return s.browser().ask("/api/stripe", { body, headers: { "Stripe-Signature": await sign(JSON.stringify(body)) } }); };
  const buy = (credits: unknown, pay = "usd") => mei.ask("/api/account/pro-credits", { body: { credits, pay, lang: "en" } });
  const pay = (x: Session) => Object.assign(x, { status: "complete", payment_status: "paid", payment_intent: `pi_${x.id}` });
  const bought = async (credits = 200, how = "usd") => { expect((await buy(credits, how)).status).toBe(200); const x = pay(sessions.at(-1)!); await hook("checkout.session.completed", x); return x; };
  const id = s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'mei@x.test'")[0].id;
  const page = () => mei.json<ProPage>("/api/account/pro"), left = async () => (await page()).credits.left;
  const read = () => mei.ask("/api/today");
  const refund = (x: Session, who = mei) => who.ask("/api/account/pro-credits-back", { body: { id: x.client_reference_id } });
  /** An order as if it had been paid, without Stripe. */
  const lot = (n: string, credits: number, ends: number) => s.rows("INSERT INTO credit_orders (id, user_id, at, credits, price, currency, state, paid, ends) VALUES (?, ?, 0, ?, 500, 'usd', 'paid', ?, ?)", n, id, credits as never, Date.now() as never, ends as never);
  return { s, boss, mei, id, sessions, forms, hook, buy, pay, bought, page, left, read, refund, lot };
}

describe("before credits are open to everybody", () => {
  const SHUT: ProSale = { ...OPEN, pack: { ...OPEN.pack, on: false } };
  test("nobody else sees or buys them, and a single day is sold; an administrator tries them", async () => {
    const o = await open(SHUT), out = o.s.browser();
    expect((await o.boss.json<AdminPro>("/api/admin/pro")).sale.pack.on).toBe(false);
    for (const at of ["/pricing", "/pricing/zh", "/pricing?pay=yuan"]) for (const who of [out, o.mei]) {
      const t = await (await who.ask(at)).text();
      expect([at, /credits?\b|点数|prtop/i.test(t.replace(/<(script|style)[\s\S]*?<\/\1>/g, "")), t.includes("plan=day")]).toEqual([at, false, true]);
    }
    for (const pay of ["usd", "yuan"]) expect((await o.buy(200, pay)).status).toBe(404);
    expect((await o.mei.ask("/api/account/pro-buy", { body: { plan: "day", pay: "usd" } })).status).toBe(200);
    await o.read();
    expect(((await (await o.read()).json()) as DayOver).credits).toBeNull();
    expect((await o.mei.json<UsesToday>("/api/account/uses")).credits.sold).toBe(false);
    const boss = await (await o.boss.ask("/pricing")).text();
    expect([boss.includes("prtop"), boss.includes("plan=day")]).toEqual([true, true]);
    expect((await o.boss.ask("/api/account/pro-credits", { body: { credits: 200, pay: "usd" } })).status).toBe(200);
  });
  test("opened, what is ticked is sold: a single day, credits, both or neither", async () => {
    const o = await open();
    for (const [day, credits] of [[true, true], [true, false], [false, true], [false, false]]) {
      const off = ([["day", day], ["credits", credits]] as const).filter(([, on]) => !on).map(([p]) => p);
      expect((await o.boss.ask("/api/admin/pro-sale", { body: { ...OPEN, off, sub: { ...OPEN.sub, off } } })).status).toBe(200);
      for (const at of ["/pricing", "/pricing/zh"]) {
        const t = await (await o.s.browser().ask(at)).text();
        expect([at, t.includes("plan=day"), /A single day<\/dt>|买 1 天<\/dt>/.test(t), t.includes("prtop"), />(Credits|点数)<\/dt>/.test(t)]).toEqual([at, day, day, credits, credits]);
      }
      expect(await soldNow(o.s.env)).toEqual({ day, credits });
      expect((await o.mei.ask("/api/account/pro-buy", { body: { plan: "day" } })).status).toBe(day ? 200 : 404);
      expect((await o.buy(200)).status).toBe(credits ? 200 : 404);
    }
  });
  test("settings saved before there were credits keep them closed on the live site, open on staging", async () => {
    const o = await open(), staging = { ...o.s.env, ACCOUNTS: { ...o.s.env.ACCOUNTS! }, STAGE: "staging" };
    o.s.rows("UPDATE settings SET value = ? WHERE key = 'pro'", JSON.stringify({ on: true, day: 5, month: 60, year: 528, sub: { on: true, day: 2, month: 9, year: 79 } }));
    expect((await offerFor(o.s.env, null))!.sub).toEqual({ credits: 5, day: 2, month: 9, year: 79, off: ["credits"], open: true });
    expect([await soldNow({ ...o.s.env, ACCOUNTS: { ...o.s.env.ACCOUNTS! } }), await soldNow(staging), (await openOffer(staging))!.sub!.off]).toEqual([{ day: true, credits: false }, { day: true, credits: true }, undefined]);
  });
  test("one way that would sell nothing is refused", async () => {
    const o = await open(), off = ["day", "month", "year"] as const;
    expect((await o.boss.ask("/api/admin/pro-sale", { body: { ...SHUT, off } })).status).toBe(400);
    expect((await o.boss.ask("/api/admin/pro-sale", { body: { ...OPEN, off } })).status).toBe(200);
  });
});

describe("buying credits", () => {
  test("in dollars Managed Payments sells them, in yuan the wallets do, and they are there once paid, once", async () => {
    const o = await open();
    const x = await o.bought(600);
    expect(o.forms[0]).toMatchObject({ mode: "payment", "managed_payments[enabled]": "true", "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": "1500", "line_items[0][price_data][tax_behavior]": "inclusive", "line_items[0][price_data][product_data][tax_code]": PRO.taxCode, success_url: `https://x.test/app/account?paid=${x.client_reference_id}#credits` });
    for (const k of Object.keys(o.forms[0])) expect(k).not.toMatch(/custom_text|payment_method|adaptive_pricing/);
    await o.hook("checkout.session.async_payment_succeeded", x);
    await o.bought(200, "yuan");
    expect(o.forms[1]).toMatchObject({ "managed_payments[enabled]": "false", "allowed_payment_method_types[1]": "wechat_pay", "line_items[0][price_data][currency]": "cny", "line_items[0][price_data][unit_amount]": "3300" });
    const { credits, until } = await o.page();
    expect([credits.left, until, credits.orders.map((r) => [r.price, r.currency, r.ends - r.paid])]).toEqual([800, null, expect.arrayContaining([[15, "usd", 180 * DAY], [33, "cny", 180 * DAY]])]);
    expect((await o.boss.json<AdminPro>("/api/admin/pro")).credits).toHaveLength(2);
    expect((await o.boss.json<AdminUserPage>(`/api/admin/user?id=${o.id}`)).credits).toBe(800);
  });
  test("only whole packs up to the most, and nothing for another amount", async () => {
    const o = await open();
    for (const n of [0, 100, 250, 2200, "200", null, -200]) expect((await o.buy(n)).status).toBe(400);
    expect((await o.buy(200)).status).toBe(200);
    const x = o.pay(o.sessions[0]);
    await o.hook("checkout.session.completed", { ...x, amount_total: 1 });
    await o.hook("checkout.session.completed", { ...x, currency: "cny" });
    expect(await o.left()).toBe(0);
    // coming back settles it without the message
    expect((await o.mei.json<ProPage>("/api/account/pro-check", { body: { id: x.client_reference_id } })).credits.left).toBe(200);
  });
  test("not sold one way, not sold that way; the daily run finds a payment nobody told us of", async () => {
    const o = await open({ ...OPEN, off: ["credits"] });
    expect((await o.buy(200, "yuan")).status).toBe(404);
    await o.buy(200);
    o.pay(o.sessions[0]);
    await sweepPro(o.s.env, Date.now() + 3 * 3600_000);
    expect(await o.left()).toBe(200);
  });
  test("how long they last is set for what is bought next, never longer than six months, and every page says it", async () => {
    const o = await open(), set = async (days: unknown) => (await o.boss.ask("/api/admin/pro-sale", { body: { ...OPEN, pack: { ...OPEN.pack, days } } })).status;
    expect(CREDITS.mostDays).toBeLessThanOrEqual(180); // the shortest six months have 181
    for (const n of [181, 29, 0, 45.5, "90", null, undefined]) expect([n, await set(n)]).toEqual([n, 400]);
    await o.bought(200);
    // on the way to pay when it changes: the days it was sold with
    await o.buy(400);
    const waiting = o.sessions.at(-1)!;
    expect(await set(90)).toBe(200);
    await o.hook("checkout.session.completed", o.pay(waiting));
    await o.bought(600);
    const days = Object.fromEntries((await o.page()).credits.orders.map((r) => [r.credits, (r.ends - r.paid) / DAY]));
    expect(days).toEqual({ 200: 180, 400: 180, 600: 90 });
    expect(o.forms.map((f) => f["line_items[0][price_data][product_data][name]"].match(/\d+ days/)![0])).toEqual(["180 days", "180 days", "90 days"]);
    for (const at of ["/pricing", "/pricing/zh"]) {
      const t = await (await o.s.browser().ask(at)).text();
      expect([at, t.match(/\b90 (days|天)/g)!.length, /\b180 (days|天)|DAYS/.test(t)]).toEqual([at, 2, false]);
    }
    expect(await withDays({ ...o.s.env, ACCOUNTS: { ...o.s.env.ACCOUNTS! } }, `good for ${DAYS_LEFT_OPEN} days`)).toBe("good for 90 days");
  });
});

describe("spending them", () => {
  test("the day's own uses go first, then each takes its credits; without any it says what they would do", async () => {
    const o = await open();
    expect((await o.read()).status).toBe(200);
    const no = await o.read();
    expect([no.status, ((await no.json()) as DayOver).credits]).toEqual([429, { cost: 1, left: 0, sold: true }]);
    await o.bought();
    expect(await o.left()).toBe(200);
    for (let i = 0; i < 3; i++) expect((await o.read()).status).toBe(200);
    expect(await o.left()).toBe(197);
    const u = await o.mei.json<UsesToday>("/api/account/uses");
    expect([u.features.find((f) => f.id === "today")!.used, u.credits.left, u.credits.next]).toEqual([4, 197, 197]);
  });
  test("what a use takes is the administrator's number, and 0 means credits do not pay for it", async () => {
    const o = await open({ ...OPEN, pack: { ...OPEN.pack, costs: { ...OPEN.pack.costs, today: 7, feed: 0 } } });
    await o.bought();
    await o.read(); await o.read();
    expect(await o.left()).toBe(193);
    o.s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, date('now'), 'feed', 24)", o.id);
    const { token } = await o.mei.json<{ token: string }>("/api/account/token", { body: { name: "t" } });
    const no = await o.s.browser().ask("/feed.xml", { headers: { Authorization: `Bearer ${token}` } });
    expect([no.status, ((await no.json()) as DayOver).credits]).toEqual([429, null]);
    expect(await o.left()).toBe(193);
  });
  test("many at once take no more than there is", async () => {
    const o = await open();
    o.lot("a", 5, Date.now() + DAY);
    await o.read();
    const got = (await Promise.all(Array.from({ length: 12 }, () => o.read()))).map((r) => r.status);
    expect([got.filter((x) => x === 200).length, got.filter((x) => x === 429).length, await o.left()]).toEqual([5, 7, 0]);
    // one that was refused does not count as a use
    expect(o.s.rows("SELECT n FROM feature_uses WHERE feature = 'today'")).toEqual([{ n: 6 }]);
  });
  test("the ones that end first go first, a use can take from two orders, and giving back restores both", async () => {
    const o = await open(), db = o.s.env.ACCOUNTS!, now = Date.now();
    o.lot("late", 10, now + 9 * DAY); o.lot("soon", 2, now + DAY); o.lot("gone", 50, now - 1);
    const { use } = (await takeCredits(db, o.id, "check", 3)) as PaidUse;
    expect(o.s.rows("SELECT lot, credits FROM credit_spends ORDER BY credits")).toEqual([{ lot: "late", credits: 1 }, { lot: "soon", credits: 2 }]);
    expect(await creditsLeft(db, o.id)).toEqual({ left: 9, next: 9, ends: now + 9 * DAY });
    expect(await takeCredits(db, o.id, "download", 10)).toBeNull();
    await giveBack(db, use);
    expect((await creditsLeft(db, o.id)).left).toBe(12);
  });
  test("an answer of the database that is lost takes no credits without a page", async () => {
    // each case: what the database still says after it has taken them, and what is left once all is quiet
    const waits = CREDITS.backMs;
    CREDITS.backMs = [1, 1, 1];
    try {
      for (const [says, left, n] of [["that they are taken", 4, 2], ["nothing for a while", 5, 1], ["nothing, and took none", 5, 1]] as const) {
        const o = await open(), real = o.s.env.ACCOUNTS!;
        o.lot("a", 5, Date.now() + DAY);
        await o.read();
        let down = 0;
        const lost = () => { throw new Error("Network connection lost."); };
        o.s.env.ACCOUNTS = { ...real,
          prepare: (q: string) => { const s = real.prepare(q), wrap = (b: ReturnType<typeof s.bind>) => ({ q, all: () => (down && q.includes("credit_spends WHERE use") && down-- ? lost() : b.all()) }); return { ...s, q, bind: (...v: unknown[]) => wrap(s.bind(...v)) }; },
          batch: async (list: { q: string }[]) => {
            if (list.some((x) => x.q.startsWith("INSERT INTO credit_spends"))) {
              if (!says.endsWith("none")) await real.batch(list as never);
              down = says.startsWith("that") ? 0 : 3;
              lost();
            }
            return real.batch(list as never);
          } } as never;
        // Mei's one use of the day is gone, so this takes a credit
        expect([says, (await o.read()).status]).toEqual([says, 200]);
        await new Promise((r) => setTimeout(r, 30));
        await o.s.settle();
        o.s.env.ACCOUNTS = real;
        expect([says, await o.left(), o.s.rows("SELECT n, paid FROM feature_uses WHERE feature = 'today'")]).toEqual([says, left, [{ n, paid: n - 1 }]]);
      }
    } finally { CREDITS.backMs = waits; }
  });
  test("a request that fails gives them back, over HTTP and in an AI app", async () => {
    const o = await open();
    await o.bought();
    o.s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, date('now'), 'check', 3), (?, date('now'), 'mcp', 5)", o.id, o.id);
    expect((await o.mei.ask("/api/check?term=")).status).toBe(400);
    const r = await o.mei.json<{ result: { isError?: boolean } }>("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_term", arguments: { term: "" } } } });
    expect(r.result.isError).toBe(true);
    await o.s.settle();
    expect([await o.left(), o.s.rows("SELECT feature, n FROM feature_uses WHERE feature IN ('check', 'mcp') ORDER BY feature")]).toEqual([200, [{ feature: "check", n: 3 }, { feature: "mcp", n: 5 }]]);
    await o.mei.json("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_days", arguments: {} } } });
    expect(await o.left()).toBe(199);
  });
  test("an administrator and a site that only counts spend none", async () => {
    const o = await open();
    await o.bought();
    await o.boss.ask("/api/admin/limits", { body: { on: false, features: LIMITS.first } });
    for (let i = 0; i < 4; i++) await o.read();
    expect(await o.left()).toBe(200);
  });
  // every address that is one use of a feature: a new feature with one has to be added
  const AT: Partial<Record<Feature, string>> = {
    today: "/api/today", check: "/api/check?term=tab", term: "/api/stores?term=tab", terms: "/api/terms", extension: `/api/item?id=${"a".repeat(32)}`, compare: `/api/compare?ids=${"a".repeat(32)},${"b".repeat(32)}`,
    mine: "/api/mine", listing: "/api/listing", names: "/api/name", search: "/api/items?q=tab", lists: "/api/board?kind=new", publisher: "/api/dev?name=x", sites: "/api/sites", here: "/api/sites/here?s=x.com", beside: `/api/item/here?id=${"a".repeat(32)}`, ports: "/api/ports", signals: "/api/signals", reports: "/api/week",
    record: "/data/record.json", replay: "/api/replay", following: "/api/follow", feed: "/feed.xml", download: "/data/export/terms.csv", mcp: "/mcp",
  };
  test("with the day's uses and the credits used up every feature stops, on the site, with a token and in an AI app, without Pro and with it", async () => {
    // the scheduled mail is nothing anybody asks for
    expect(FEATURES.filter((f) => !AT[f])).toEqual(["weekly"]);
    const costs = Object.fromEntries(FEATURES.map((f) => [f, 5])) as ProSale["pack"]["costs"], o = await open({ ...OPEN, pack: { ...OPEN.pack, costs } }), day = new Date().toISOString().slice(0, 10);
    expect((await o.boss.ask("/api/admin/limits", { body: { on: true, off: [], features: Object.fromEntries(FEATURES.map((f) => [f, { visitor: 1, member: 1, pro: 2 }])) } })).status).toBe(200);
    const { token } = await o.mei.json<{ token: string }>("/api/account/token", { body: { name: "t" } }), Authorization = `Bearer ${token}`, app = o.s.browser();
    const call = (name: string) => ({ body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { term: "tab" } } } });
    /** "stopped", or what came instead. */
    const site = async (f: Feature) => { const r = await o.mei.ask(AT[f]!, ["listing", "names"].includes(f) ? { body: {} } : {}); return r.status === 429 || (f === "download" && r.status === 303) ? "stopped" : r.status; };
    const byToken = async (f: Feature) => { const r = await app.ask(AT[f]!, { headers: { Authorization }, ...(["listing", "names"].includes(f) && { body: {} }) }); return r.status === 429 || (f === "download" && r.status === 303) ? "stopped" : r.status; };
    const agent = async (tool: string) => { const { result } = await app.json<{ result: { isError?: boolean; content: { text: string }[] } }>("/mcp", { ...call(tool), headers: { Authorization } }); return result.isError && result.content[0].text.startsWith("That was all for today") ? "stopped" : result.content[0].text; };
    for (const pro of [false, true]) {
      if (pro) o.s.rows("INSERT INTO pro_orders (id, user_id, at, plan, days, price, state, paid) VALUES ('p', ?, 0, 'month', 30, 6000, 'paid', ?)", o.id, Date.now() as never);
      const env = { ...o.s.env, ACCOUNTS: { ...o.s.env.ACCOUNTS! } }; // nothing remembered from before Pro
      Object.assign(o.s.env, env);
      const usedUp = () => { for (const f of FEATURES) o.s.rows("INSERT OR REPLACE INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, ?, ?)", o.id, day, f, (pro ? 2 : 1) as never); };
      // none left, and then fewer than one use takes: those stay
      for (const rest of [0, 4]) {
        o.s.rows("DELETE FROM credit_orders");
        if (rest) o.lot(`few${pro}`, rest, Date.now() + DAY);
        usedUp();
        for (const f of FEATURES) if (AT[f] && f !== "mcp") expect([pro, rest, f, await site(f), await byToken(f)]).toEqual([pro, rest, f, "stopped", "stopped"]);
        for (const tool of ["list_days", ...Object.keys(TOOL_OF).filter((t) => o.s.env.DB || ["get_day", "get_term", "get_brief", "get_week", "get_record", "get_alerts", "check_term"].includes(t))]) expect([pro, rest, tool, await agent(tool)]).toEqual([pro, rest, tool, "stopped"]);
        // an instant check made by an AI app is one of the day's checks too
        o.s.rows("DELETE FROM feature_uses WHERE feature = 'mcp'");
        expect([await agent("check_term"), await o.left()]).toEqual(["stopped", rest]);
      }
      // enough for one use: that one goes, and the next is stopped
      o.s.rows("DELETE FROM credit_orders");
      o.lot(`one${pro}`, 5, Date.now() + DAY);
      usedUp();
      expect([await site("today"), await site("today"), await o.left()]).toEqual([200, "stopped", 0]);
    }
  });
  test("an administrator goes on without credits, and has as many afterwards", async () => {
    const o = await open(), boss = o.s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'boss@x.test'")[0].id;
    for (const credits of [0, 50]) {
      o.s.rows("DELETE FROM credit_orders");
      if (credits) o.s.rows("INSERT INTO credit_orders (id, user_id, at, credits, price, currency, state, paid, ends) VALUES ('b', ?, 0, ?, 500, 'usd', 'paid', ?, ?)", boss, credits as never, Date.now() as never, (Date.now() + DAY) as never);
      for (let i = 0; i < 4; i++) expect((await o.boss.ask("/api/today")).status).toBe(200);
      const u = await o.boss.json<UsesToday>("/api/account/uses");
      expect([u.admin, u.credits.left]).toEqual([true, credits]);
    }
    expect(o.s.rows("SELECT 1 FROM credit_spends")).toEqual([]);
  });
  test("with real charges on an administrator is counted, charged and stopped like anybody, and can always turn it off", async () => {
    const o = await open(), id = o.s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'boss@x.test'")[0].id, read = async () => (await o.boss.ask("/api/today")).status;
    const { token } = await o.boss.json<{ token: string }>("/api/account/token", { body: { name: "t" } }), Authorization = `Bearer ${token}`;
    o.s.rows("INSERT INTO credit_orders (id, user_id, at, credits, price, currency, state, paid, ends) VALUES ('b', ?, 0, 2, 500, 'usd', 'paid', ?, ?)", id, Date.now() as never, (Date.now() + DAY) as never);
    const mine = async () => { const [u, m] = [await o.boss.json<UsesToday>("/api/account/uses"), await o.boss.json<Me>("/api/me")]; return [u.admin, u.credits.left, m.user!.admin, !!m.user!.held]; };
    for (let i = 0; i < 3; i++) expect(await read()).toBe(200);
    await o.s.settle();
    // nobody else has the switch
    expect((await o.mei.ask("/api/account/held", { body: { on: true } })).status).toBe(404);
    expect((await o.boss.ask("/api/account/held", { body: { on: true } })).status).toBe(200);
    // the day starts again: one use without Pro, two credits, the end
    expect([await read(), await read(), await read(), await read(), await mine()]).toEqual([200, 200, 200, 429, [false, 0, true, true]]);
    // the same with a token and in an AI app
    expect((await o.s.browser().ask("/api/today", { headers: { Authorization } })).status).toBe(429);
    o.s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, date('now'), 'mcp', 5)", id);
    const app = await o.s.browser().ask("/mcp", { headers: { Authorization }, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_days", arguments: {} } } });
    expect(await app.text()).toContain("This takes Pro.");
    // the admin pages stay open, the other account keeps its own count, and the day can start again
    expect([(await o.boss.ask("/api/admin/pro")).status, (await o.read()).status]).toEqual([200, 200]);
    expect((await o.boss.ask("/api/account/held-day", { body: {} })).status).toBe(200);
    expect([await read(), await read()]).toEqual([200, 429]);
    // with Pro it has the uses of Pro
    o.s.rows("INSERT INTO pro_orders (id, user_id, at, plan, days, price, state, paid) VALUES ('p', ?, 0, 'month', 30, 6000, 'paid', ?)", id, Date.now() as never);
    o.s.env.ACCOUNTS = { ...o.s.env.ACCOUNTS! };
    expect([await read(), await read()]).toEqual([200, 429]);
    expect((await o.boss.ask("/api/account/held", { body: { on: false } })).status).toBe(200);
    expect([await read(), await read(), await mine()]).toEqual([200, 200, [true, 0, true, false]]);
    expect(o.s.rows("SELECT what FROM admin_log WHERE what LIKE 'held%' ORDER BY at, what")).toHaveLength(2);
  });
  test("uses paid with credits take nothing from those Pro gives on the same day", async () => {
    const o = await open(), id = o.id, today = async () => byLeft((await o.mei.json<UsesToday>("/api/account/uses")).features).limited.find((l) => l.id === "today")!.left;
    await o.bought(200);
    const read = async () => { const r = await o.read(); await o.s.settle(); return [r.status, await o.left()]; };
    expect([await read(), await read(), await read()]).toEqual([[200, 200], [200, 199], [200, 198]]);
    expect(await today()).toBe(0);
    // Pro has two a day here: one was used, two were paid for
    o.s.rows("INSERT INTO pro_orders (id, user_id, at, plan, days, price, state, paid) VALUES ('p', ?, 0, 'month', 30, 6000, 'paid', ?)", id, Date.now() as never);
    o.s.env.ACCOUNTS = { ...o.s.env.ACCOUNTS! };
    expect(await today()).toBe(1);
    expect([await read(), await read()]).toEqual([[200, 198], [200, 197]]);
  });
  test("what an administrator read before real charges does not count against the month", async () => {
    const o = await open(), id = o.s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'boss@x.test'")[0].id;
    o.s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, date('now', '-3 day'), 'rows', 90000)", id);
    expect((await o.boss.ask("/api/account/held", { body: { on: true } })).status).toBe(200);
    expect((await o.boss.ask("/api/today")).status).toBe(200);
  });
  test("uses paid with credits do not cost somebody the money back for Pro", async () => {
    const o = await open();
    o.lot("a", 100, Date.now() + DAY);
    await o.read(); await o.read(); await o.read();
    o.s.rows("INSERT INTO pro_orders (id, user_id, at, plan, days, price, state, paid) VALUES ('p', ?, 0, 'month', 30, 6000, 'paid', ?)", o.id, Date.now() as never);
    expect((await o.page()).orders[0]).toMatchObject({ used: false });
  });
});

describe("the money back and the end", () => {
  test("within the days and with none spent; they stop counting at once, and Stripe marks the order", async () => {
    const o = await open(), x = await o.bought();
    expect((await o.refund(x, o.boss)).status).toBe(409);
    const p = (await (await o.refund(x)).json()) as ProPage;
    expect([p.credits.left, p.credits.orders[0].state]).toEqual([0, "asked"]);
    expect((await o.boss.json<AdminHome>("/api/admin/home")).waiting.pro).toBe(1);
    await o.hook("charge.refunded", { payment_intent: x.payment_intent, customer: null, refunded: true });
    await o.hook("checkout.session.completed", x);
    expect((await o.page()).credits).toMatchObject({ left: 0, orders: [{ state: "refunded" }] });
  });
  test("not once one was spent, nor after the days", async () => {
    const o = await open(), x = await o.bought(), y = await o.bought();
    await o.read(); await o.read();
    expect([(await o.refund(x)).status, (await o.refund(y)).status].sort()).toEqual([200, 409]);
    const z = await o.bought();
    o.s.rows("UPDATE credit_orders SET paid = paid - ? WHERE id = ?", (CREDITS.refundDays * DAY + 1) as never, z.client_reference_id);
    expect((await o.refund(z)).status).toBe(409);
  });
  test("the most of a day holds with credits too: it takes none, offers none and says why", async () => {
    const o = await open(), limits = (caps: object) => o.boss.ask("/api/admin/limits", { body: { on: true, features: { ...LIMITS.first, download: { visitor: 1, member: 1, pro: 2 } }, caps: { ...LIMITS.caps, ...caps } } });
    expect((await limits({ download: 3 })).status).toBe(200);
    await o.bought();
    const file = async () => (await o.mei.ask("/data/export/terms.csv")).status, got = [];
    for (let i = 0; i < 5; i++) got.push(await file());
    await o.s.settle();
    expect([got, await o.left()]).toEqual([[200, 200, 200, 303, 303], 180]);
    const u = await o.mei.json<UsesToday>("/api/account/uses"), f = u.features.find((x) => x.id === "download")!;
    expect([f.used, f.limit, f.most, creditsAt(u, "download"), creditsAt(u, "check")?.left]).toEqual([3, 1, 3, null, 180]);
  });
  test("a page over the most of a day answers with that number", async () => {
    const o = await open();
    await o.boss.ask("/api/admin/limits", { body: { on: true, features: { ...LIMITS.first, check: { visitor: 1, member: 1, pro: 2 } }, caps: { ...LIMITS.caps, check: 2 } } });
    await o.bought();
    o.s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, 'check', 2)", o.id, new Date().toISOString().slice(0, 10));
    const r = await o.mei.ask("/api/check?term=tab");
    expect([r.status, await r.json()]).toEqual([429, expect.objectContaining({ feature: "check", limit: 2, cap: true, pro: null })]);
  });
  test("they end, and what they were spent on is deleted later", async () => {
    const o = await open();
    await o.bought();
    await o.read(); await o.read();
    o.s.rows("UPDATE credit_orders SET ends = ?", (Date.now() - 1) as never);
    expect([await o.left(), (await o.read()).status]).toEqual([0, 429]);
    await sweepPro(o.s.env);
    expect(o.s.rows("SELECT 1 FROM credit_spends")).toHaveLength(1);
    await sweepPro(o.s.env, Date.now() + (CREDITS.keepDays + 1) * DAY);
    expect(o.s.rows("SELECT 1 FROM credit_spends")).toHaveLength(0);
  });
  test("the account deleted: the payment stays, without whose it was and what it was spent on", async () => {
    const o = await open();
    await o.bought();
    await o.read(); await o.read();
    expect((await o.mei.ask("/api/account/delete", { body: {} })).status).toBe(200);
    expect([o.s.rows("SELECT user_id, state FROM credit_orders"), o.s.rows("SELECT 1 FROM credit_spends")]).toEqual([[{ user_id: null, state: "paid" }], []]);
  });
  test("settings that make no sense are refused", async () => {
    const o = await open(), save = async (pack: object) => (await o.boss.ask("/api/admin/pro-sale", { body: { ...OPEN, pack: { ...OPEN.pack, ...pack } } })).status;
    for (const pack of [{ size: 0 }, { most: 250 }, { most: 100 }, { size: 1, most: CREDITS.mostPacks + 1 }, { costs: {} }, { costs: { ...OPEN.pack.costs, check: 1.5 } }, { costs: { ...OPEN.pack.costs, check: -1 } }]) expect(await save(pack)).toBe(400);
    expect(await save({ size: 100, most: 5000 })).toBe(200);
  });
});
