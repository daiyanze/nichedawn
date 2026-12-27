// The free trial of a new account, through the Worker.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { LIMITS, MINE, PRO, TRIAL } from "../src/config";
import { FEATURES } from "../src/features";
import type { AdminFree, AdminUserPage, DayOver, Limits, Me, MinePage, Rules, SponsorsNow, UsesToday } from "../src/me";
import { landingPrices, pricingPage } from "../src/pricing";
import { limitOf, pastFree, rulesOf, takeRows, takesPro } from "../src/rules";
import { sweepTrials } from "../src/trial";
import { site } from "./help/site";

const DAY = 86400_000, AT = "/api/admin/free";
const rules = (over: Partial<Rules> = {}): Rules => ({ on: true, off: [], features: Object.fromEntries(FEATURES.map((f) => [f, f === "mine" ? { visitor: 0, member: null, pro: null } : { visitor: 0, member: 1, pro: 3 } as Limits])) as Rules["features"], ...over });

async function start(over: Partial<Rules> = {}) {
  const s = site(), boss = s.browser();
  await boss.byCode("boss@x.test");
  // as on the live site, where the administrator has never had one
  s.rows("UPDATE user SET trial_from = NULL, trial = NULL");
  expect((await boss.ask("/api/admin/limits", { body: rules(over) })).status).toBe(200);
  expect((await boss.ask(AT, { body: { on: true, days: 7 } })).status).toBe(200);
  const join = async (email: string) => { const b = s.browser(); expect((await b.byCode(email)).status).toBe(200); return b; };
  const user = (email: string) => s.rows<{ id: string; trial_from: number | null; trial: number | null }>("SELECT id, trial_from, trial FROM user WHERE email = ?", email)[0];
  /** The trial ended an hour ago. A Worker remembers its end for some seconds, so the administrator's way is used. */
  const end = async (email: string) => expect((await boss.ask("/api/admin/user-trial", { body: { id: user(email).id, days: 0 } })).status).toBe(200);
  return { s, boss, join, user, end };
}
const uses = async (b: { ask(p: string): Promise<Response> }, n: number) => { const out: number[] = []; for (let i = 0; i < n; i++) out.push((await b.ask(`/data/record.json?${i}`)).status); return out; };

describe("the free trial", () => {
  test("a new account has the limits of Pro, and what everybody has after it", async () => {
    const { join, user, end } = await start(), before = Date.now(), ann = await join("ann@x.test"), u = user("ann@x.test");
    expect(u.trial! - u.trial_from!).toBe(7 * DAY);
    expect(u.trial_from!).toBeGreaterThanOrEqual(before);
    const me = await ann.json<Me>("/api/me");
    expect([me.user!.pro, me.user!.trial, me.trialDays]).toEqual([null, u.trial, 7]);
    let left = await ann.json<UsesToday>("/api/account/uses");
    expect([left.pro, left.trial, left.features[0].limit]).toEqual([false, u.trial, 3]);
    expect((await ann.json<MinePage>("/api/mine")).most).toBe(MINE.pro);
    expect(await uses(ann, 4)).toEqual([200, 200, 200, 429]);
    await end("ann@x.test");
    left = await ann.json<UsesToday>("/api/account/uses");
    expect([left.trial, left.past, left.features[0].limit]).toEqual([null, true, 0]);
    expect((await ann.json<Me>("/api/me")).user!.trial).toBeNull();
    expect((await ann.ask("/api/mine")).status).toBe(429);
  });

  test("a personal token has it too, and whoever is in it still sees sponsors", async () => {
    const { join, s } = await start(), ann = await join("ann@x.test");
    const { token } = await ann.json<{ token: string }>("/api/account/token", { body: { name: "x" } });
    const by = s.browser();
    const got: number[] = [];
    for (let i = 0; i < 4; i++) got.push((await by.ask("/data/record.json", { headers: { Authorization: `Bearer ${token}` } })).status);
    expect(got).toEqual([200, 200, 200, 429]);
    expect(await ann.json<SponsorsNow>("/api/sponsor")).toEqual(await s.browser().json<SponsorsNow>("/api/sponsor"));
  });

  test("accounts nobody pays for behind one connection still count together", async () => {
    const caps = { ...structuredClone(LIMITS.caps), rows: { visitor: 1, pro: 50 }, network: 3 };
    const { s } = await start({ caps, features: Object.fromEntries(FEATURES.map((f) => [f, { visitor: null, member: null, pro: null }])) as Rules["features"] });
    const { rules: r } = await rulesOf(s.env);
    const req = new Request("https://x.test/", { headers: { "CF-Connecting-IP": "9.9.9.9" } });
    const c = (id: string, pro: number | null) => ({ person: { id, name: "", email: "" }, via: "session" as const, pro, trial: 1, cookies: [] });
    expect(await takeRows(req, s.env, r, c("a", null), 3, false)).toBeNull();
    expect(await takeRows(req, s.env, r, c("b", null), 1, false)).toMatchObject({ limit: 3 });
    expect(await takeRows(req, s.env, r, c("p", 1), 1, false)).toBeNull();
  });

  test("deleting the account and starting again gives no second one", async () => {
    const { join, s, user, end } = await start(), ann = await join("ann@gmail.com");
    await end("ann@gmail.com");
    const had = user("ann@gmail.com");
    expect((await ann.ask("/api/account/delete", { body: { email: "ann@gmail.com" } })).status).toBe(200);
    expect(s.rows("SELECT id FROM user WHERE email = 'ann@gmail.com'")).toEqual([]);
    const again = await join("a.nn@gmail.com");
    expect(user("a.nn@gmail.com")).toMatchObject({ trial_from: had.trial_from, trial: had.trial });
    expect((await again.json<UsesToday>("/api/account/uses")).features[0].limit).toBe(0);
    await sweepTrials(s.env.ACCOUNTS!, Date.now() + (TRIAL.keepDays - 1) * DAY);
    expect(s.rows("SELECT 1 FROM trial_left")).toHaveLength(1);
    await sweepTrials(s.env.ACCOUNTS!, Date.now() + (TRIAL.keepDays + 1) * DAY);
    expect(s.rows("SELECT 1 FROM trial_left")).toHaveLength(0);
  });

  test("the administrator turns it off, sets the days, and gives it to accounts that had none", async () => {
    const { boss, join, user } = await start(), ann = await join("ann@x.test");
    expect(await boss.json<AdminFree>(AT, { body: { on: false, days: 7 } })).toMatchObject({ set: { on: false, days: 7 }, running: 1, over: 0, without: 0 });
    // what was given stays
    expect((await ann.json<UsesToday>("/api/account/uses")).trial).toBe(user("ann@x.test").trial);
    const bob = await join("bob@x.test");
    expect([user("bob@x.test").trial, (await boss.json<AdminFree>(AT)).without]).toEqual([user("bob@x.test").trial_from, 1]);
    expect((await bob.json<Me>("/api/me")).trialDays).toBeUndefined();
    for (const days of [0, 1.5, TRIAL.most + 1, "7"]) expect((await boss.ask(AT, { body: { on: true, days } })).status).toBe(400);
    expect((await boss.ask(`${AT}-all`, { body: { days: 0 } })).status).toBe(400);
    const was = user("ann@x.test").trial;
    expect(await boss.json<AdminFree>(`${AT}-all`, { body: { days: 14 } })).toMatchObject({ running: 2, without: 0 });
    expect([user("ann@x.test").trial, user("boss@x.test").trial]).toEqual([was, null]);
    expect((await bob.json<UsesToday>("/api/account/uses")).features[0].limit).toBe(3);
    for (const path of [AT, `${AT}-all`, "/api/admin/user-trial"]) expect((await bob.ask(path, { body: { on: true, days: 9, id: user("bob@x.test").id } })).status).toBeGreaterThanOrEqual(400);
    const one = await boss.json<AdminUserPage>("/api/admin/user-trial", { body: { id: user("bob@x.test").id, days: 30 } });
    expect(Math.round((one.trial! - Date.now()) / DAY)).toBe(30);
    expect([one.log[0].what, one.features[0].limit]).toEqual(["user-trial:30", 3]);
  });

  test("what was used in the trial does not count against the money back", async () => {
    const { join, s, user } = await start(), now = Date.now(), day = (n: number) => new Date(now + n * DAY).toISOString().slice(0, 10);
    await join("ann@x.test");
    const { id } = user("ann@x.test"), c = { person: { id, name: "", email: "" }, via: "session" as const, pro: now + DAY, cookies: [] };
    s.rows("UPDATE user SET trial_from = ?, trial = ? WHERE id = ?", String(now - 9 * DAY), String(now - 2 * DAY), id);
    const use = (d: number) => s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, 'terms', 3)", id, day(d));
    use(-3);
    expect(await pastFree(s.env, c, now - 7 * DAY, now)).toBeNull();
    use(-1);
    expect(await pastFree(s.env, c, now - 7 * DAY, now)).toBe(day(-1));
  });

  test("the prices say it while it is given", async () => {
    const offer = { once: { ...PRO.first, open: true }, sub: null, pack: PRO.first.pack }, r = rules();
    expect(landingPrices("<!--pricing-->", "zh", offer, r, { days: 7 })).toContain("前 7 天，之后需要 Pro");
    expect(landingPrices("<!--pricing-->", "zh", offer, r)).not.toContain("试用");
    expect(pricingPage("<!--pricing-->", "en", offer, r, null, { days: 7 })).toContain("Free trial");
    expect(pricingPage("<!--pricing-->", "en", offer, r)).not.toContain("trial");
  });
});

describe("once the trial is over it takes Pro", () => {
  // as on the live site: without a login the track record is open and there is one instant check
  const OPEN = { record: { visitor: null, member: null, pro: null }, check: { visitor: 1, member: 2, pro: 3 }, today: { visitor: 0, member: null, pro: null }, sites: { visitor: 0, member: 0, pro: 0 } } as Partial<Rules["features"]>;
  const pay = () => start({ features: { ...rules().features, ...OPEN } });

  test("an account has what everybody has, says what takes Pro, and keeps the rest", async () => {
    const { s, join, end } = await pay(), ann = await join("ann@x.test");
    const { token } = await ann.json<{ token: string }>("/api/account/token", { body: { name: "x" } });
    expect((await ann.ask("/api/today")).status).toBe(200);
    await end("ann@x.test");
    const me = await ann.json<Me>("/api/me"), past = me.user!.past!;
    expect(past.at).toBeGreaterThan(Date.now() - 60_000);
    expect([past.ended.includes("today"), past.ended.includes("mcp"), past.ended.includes("record"), past.ended.includes("check"), past.ended.includes("sites")]).toEqual([true, true, false, false, false]);
    // closed to everybody is another thing than takes Pro
    expect(me.closed).toEqual(["sites"]);
    const left = await ann.json<UsesToday>("/api/account/uses");
    expect([left.past, left.trial, left.features.find((f) => f.id === "check")!.limit, left.features.find((f) => f.id === "today")!.limit]).toEqual([true, null, 1, 0]);
    for (const path of ["/api/today", "/api/names", "/api/suggest?q=a", "/api/mine"]) {
      const r = await ann.ask(path), b = (await r.json()) as DayOver;
      expect([path, r.status, b.ended, b.limit, r.headers.get("Retry-After")]).toEqual([path, 429, true, 0, null]);
    }
    expect((await ann.ask("/data/record.json")).status).toBe(200);
    expect((await s.browser().ask("/api/today", { headers: { Authorization: `Bearer ${token}` } })).status).toBe(429);
    expect((await s.browser().ask("/data/record.json")).status).toBe(200);
    for (const path of ["/api/account", "/api/account/pro", "/api/account/uses"]) expect([path, (await ann.ask(path)).status]).toEqual([path, 200]);
    expect((await ann.ask("/api/account/follow", { body: { drop: { terms: ["a"] } } })).status).toBe(200);
    expect((await ann.ask("/api/account/delete", { body: { email: "ann@x.test" } })).status).toBe(200);
  });

  test("an AI app hears it too", async () => {
    const { s, join, end } = await pay(), ann = await join("ann@x.test");
    const { token } = await ann.json<{ token: string }>("/api/account/token", { body: { name: "x" } });
    await end("ann@x.test");
    const r = await s.browser().ask("/mcp", { headers: { Authorization: `Bearer ${token}` }, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_extension", arguments: { query: "tab" } } } });
    expect(await r.text()).toContain("this takes Pro now");
  });

  test("credits still go for it, and Pro brings all of it back", async () => {
    const { s, join, user, end } = await pay(), ann = await join("ann@x.test");
    await end("ann@x.test");
    const { id } = user("ann@x.test"), now = Date.now();
    expect((await ann.ask("/api/items?q=tab")).status).toBe(429);
    s.rows("INSERT INTO credit_orders (id, user_id, at, credits, price, currency, state, paid, ends) VALUES ('c', ?, 0, 3, 500, 'usd', 'paid', ?, ?)", id, String(now), String(now + DAY));
    const spent = () => s.rows<{ n: number }>("SELECT coalesce(sum(credits), 0) AS n FROM credit_spends")[0].n;
    expect((await ann.json<Me>("/api/me")).user!.past!.ended).not.toContain("search");
    const res = await ann.ask("/api/items?q=tab");
    // the test site has no database of extensions: the answer fails, so nothing is taken; what matters is that it was asked
    expect([res.status === 429, spent()]).toEqual([false, res.ok ? 1 : 0]);
    const c = { person: { id, name: "", email: "" }, via: "session" as const, pro: now + DAY, trial: null, past: { at: now }, cookies: [] }, { rules: r } = await rulesOf(s.env);
    expect([limitOf(r, "search", c), limitOf(r, "search", { ...c, pro: null }), takesPro(r, "search", c), takesPro(r, "search", { ...c, pro: null })]).toEqual([3, 0, false, true]);
  });

  test("without a trial it takes Pro from the start, for an account that never had any too, and what was saved before is read", async () => {
    const { s, boss, join, user, end } = await pay(), old = await join("old@x.test");
    await end("old@x.test");
    s.rows("UPDATE user SET trial_from = NULL, trial = NULL WHERE email = 'old@x.test'");
    // an option from when a free account went on after the trial: it changes nothing any more
    s.rows("UPDATE settings SET value = ? WHERE key = 'trial'", JSON.stringify({ on: false, days: 9, after: "free" }));
    expect((await boss.json<AdminFree>(AT)).set).toEqual({ on: false, days: 9 });
    const ann = await join("ann@x.test"), u = user("ann@x.test");
    expect(u.trial).toBe(u.trial_from);
    for (const who of [ann, old]) {
      expect((await who.json<Me>("/api/me")).user!.past!.at).toBeNull();
      expect((await who.json<UsesToday>("/api/account/uses")).features.find((f) => f.id === "check")!.limit).toBe(1);
      expect((await who.ask("/api/today")).status).toBe(429);
    }
  });

  test("an administrator is held to it only with real charges on, and reads the numbers of Pro", async () => {
    const { s, boss } = await pay();
    expect((await boss.ask("/api/today")).status).toBe(200);
    const left = await boss.json<UsesToday>("/api/account/uses");
    expect([left.admin, left.past, left.features.find((f) => f.id === "check")!.limit]).toEqual([true, undefined, 3]);
    s.rows("UPDATE user SET held = 1 WHERE email = 'boss@x.test'");
    expect([(await boss.ask("/api/today")).status, (await boss.json<Me>("/api/me")).user!.past!.at]).toEqual([429, null]);
  });

  test("whoever has an account when it goes live gets the seven days", async () => {
    const { s, join, user } = await pay();
    await join("old@x.test"); await join("bad@x.test"); await join("had@x.test");
    s.rows("UPDATE user SET trial_from = NULL, trial = NULL WHERE email <> 'had@x.test'");
    s.rows("UPDATE user SET banned = 1 WHERE email = 'bad@x.test'");
    const had = user("had@x.test");
    s.rows(readFileSync("migrations/accounts/0038_trial_for_all.sql", "utf8").replace(/^--.*$/gm, ""));
    const u = user("old@x.test");
    expect([u.trial! - u.trial_from!, Math.abs(u.trial_from! - Date.now()) < 5000]).toEqual([7 * DAY, true]);
    expect([user("bad@x.test").trial, user("boss@x.test").trial, user("had@x.test")]).toEqual([null, null, had]);
  });

  test("money goes back by the same numbers as before", async () => {
    const { s, join, user } = await pay(), now = Date.now(), today = new Date(now).toISOString().slice(0, 10);
    await join("ann@x.test");
    const { id } = user("ann@x.test"), c = { person: { id, name: "", email: "" }, via: "session" as const, pro: now + DAY, past: { at: now - 9 * DAY }, cookies: [] };
    s.rows("UPDATE user SET trial_from = ?, trial = ? WHERE id = ?", String(now - 16 * DAY), String(now - 9 * DAY), id);
    s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, 'check', 2)", id, today);
    expect(await pastFree(s.env, c, now - 7 * DAY, now)).toBeNull();
    s.rows("UPDATE feature_uses SET n = 3 WHERE user_id = ? AND feature = 'check'", id);
    expect(await pastFree(s.env, c, now - 7 * DAY, now)).toBe(today);
  });

  test("the prices promise no free uses, and say up to where money goes back", () => {
    const offer = { once: { ...PRO.first, open: true }, sub: null, pack: PRO.first.pack }, r = rules({ features: { ...rules().features, ...OPEN } });
    const en = pricingPage("<!--pricing-->", "en", offer, r, null, { days: 7 }), zh = landingPrices("<!--pricing-->", "zh", offer, r, { days: 7 });
    for (const t of ["Try all of it for 7 days, free. After that you need Pro", "then you need Pro", "<tr><td>Instant checks</td><td>1</td><td>2</td><td>3</td></tr>", "<tr><td>Today</td><td>–</td><td>No limit</td><td>No limit</td></tr>", "the numbers under “Money back up to” above", "open to everybody: Instant checks (1 a day), Track record"]) expect(en).toContain(t);
    expect(en).not.toMatch(/free account|NUMBERS/);
    expect(zh).toContain("开始免费试用");
    expect(zh).not.toContain("免费账号");
    const none = pricingPage("<!--pricing-->", "zh", offer, r, null, { days: null });
    expect(none).toContain("大部分功能需要 Pro");
    expect(none).not.toContain("开始免费试用");
  });
});
