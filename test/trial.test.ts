// The free trial of a new account, through the Worker.
import { describe, expect, test } from "bun:test";
import { LIMITS, MINE, PRO, TRIAL } from "../src/config";
import { FEATURES } from "../src/features";
import type { AdminFree, AdminUserPage, Limits, Me, MinePage, Rules, SponsorsNow, UsesToday } from "../src/me";
import { landingPrices, pricingPage } from "../src/pricing";
import { pastFree, rulesOf, takeRows } from "../src/rules";
import { sweepTrials } from "../src/trial";
import { site } from "./help/site";

const DAY = 86400_000, AT = "/api/admin/free";
const rules = (over: Partial<Rules> = {}): Rules => ({ on: true, off: [], features: Object.fromEntries(FEATURES.map((f) => [f, f === "mine" ? { visitor: 0, member: null, pro: null } : { visitor: 0, member: 1, pro: 3 } as Limits])) as Rules["features"], ...over });

async function start(over: Partial<Rules> = {}) {
  const s = site(), boss = s.browser();
  await boss.byCode("boss@x.test");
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
  test("a new account has the limits of Pro, and those of a free one after it", async () => {
    const { join, user, end } = await start(), before = Date.now(), ann = await join("ann@x.test"), u = user("ann@x.test");
    expect(u.trial! - u.trial_from!).toBe(7 * DAY);
    expect(u.trial_from!).toBeGreaterThanOrEqual(before);
    const me = await ann.json<Me>("/api/me");
    expect([me.user!.pro, me.user!.trial, me.trialDays]).toEqual([null, u.trial, 7]);
    let left = await ann.json<UsesToday>("/api/account/uses");
    expect([left.pro, left.trial, left.features[0].limit, left.features[0].after]).toEqual([false, u.trial, 3, 1]);
    expect((await ann.json<MinePage>("/api/mine")).most).toBe(MINE.pro);
    expect(await uses(ann, 4)).toEqual([200, 200, 200, 429]);
    await end("ann@x.test");
    left = await ann.json<UsesToday>("/api/account/uses");
    expect([left.trial, left.features[0].limit, left.features[0].after]).toEqual([null, 1, undefined]);
    expect((await ann.json<Me>("/api/me")).user!.trial).toBeNull();
    expect((await ann.json<MinePage>("/api/mine")).most).toBe(MINE.free);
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

  test("free accounts behind one connection still count together", async () => {
    const caps = { ...structuredClone(LIMITS.caps), rows: { visitor: 1, member: 2, pro: 50 }, network: 3 };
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
    expect((await again.json<UsesToday>("/api/account/uses")).features[0].limit).toBe(1);
    await sweepTrials(s.env.ACCOUNTS!, Date.now() + (TRIAL.keepDays - 1) * DAY);
    expect(s.rows("SELECT 1 FROM trial_left")).toHaveLength(1);
    await sweepTrials(s.env.ACCOUNTS!, Date.now() + (TRIAL.keepDays + 1) * DAY);
    expect(s.rows("SELECT 1 FROM trial_left")).toHaveLength(0);
  });

  test("the administrator turns it off, sets the days, and gives it to accounts from before", async () => {
    const { boss, join, user } = await start(), ann = await join("ann@x.test");
    expect(await boss.json<AdminFree>(AT, { body: { on: false, days: 7 } })).toMatchObject({ set: { on: false, days: 7 }, running: 1, over: 0, without: 0 });
    // what was given stays
    expect((await ann.json<UsesToday>("/api/account/uses")).trial).toBe(user("ann@x.test").trial);
    const bob = await join("bob@x.test");
    expect(user("bob@x.test").trial).toBeNull();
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
    expect(landingPrices("<!--pricing-->", "zh", offer, r, 7)).toContain("前 7 天次数和 Pro 一样");
    expect(landingPrices("<!--pricing-->", "zh", offer, r)).toContain("用来体验");
    expect(pricingPage("<!--pricing-->", "en", offer, r, null, 7)).toContain("Free trial");
    expect(pricingPage("<!--pricing-->", "en", offer, r)).not.toContain("trial");
  });
});
