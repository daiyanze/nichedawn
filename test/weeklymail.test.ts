// The scheduled mail (src/weeklymail.ts): what counts as news, who gets it and how often, and turning it off.
import { describe, expect, test } from "bun:test";
import { rulesOf, saveRules } from "../src/rules";
import { staged } from "../src/staging";
import type { FollowItem } from "../src/follow";
import type { AccountPage, AdminWeekly, MailPlan } from "../src/me";
import { itemNews, newsOf, SAMPLE, sendWeekly, sweepWeekly, termNews, weeklyApi, weeklyMail, issueOf, nextIssue, type WeeklyEnv } from "../src/weeklymail";
import type { TermIndex } from "../src/types";
import { tokyoDay } from "../src/watch";
import worker from "../src/index";
import { site } from "./help/site";

// 09:00 in Tokyo
const MONDAY = Date.parse("2026-12-21T00:00:00Z"), DAY = 86400_000, HOUR = 3600_000, W = { from: "2026-12-14", to: "2026-12-20" }, PLAN: MailPlan = { every: 7, first: "2026-12-14", hour: 9 };
const ID = "a".repeat(32), OTHER = "b".repeat(32);
const item = (more: Partial<FollowItem> = {}): FollowItem => ({ id: ID, name: "Tab Saver", users: 1000, rating: null, ratings: null, category: null, created: null, updated: null, read: "2026-12-20", gone: null, readings: [{ day: "2026-12-10", users: 1000 }, { day: "2026-12-20", users: 1020 }], changes: [], ...more });
const idx = { quiet: { "2026-12-12": [3, 9, 100, 0, "W", 1], "2026-12-18": [3, 9, 102, 0, "W", 1] }, loud: { "2026-12-12": [3, 9, 100, 0, "W", 1], "2026-12-18": [4, 9, 900, 0, "G", 1], "2026-12-21": [9, 9, 9000, 0, "S", 1] }, fresh: { "2026-12-16": [1, 9, 20, 0, "S", 1] } } as unknown as TermIndex;

describe("what is news", () => {
  test("a mail is due on its day and every so many days after, in Tokyo's days", () => {
    const at = (t: string) => Date.parse(t);
    expect([issueOf(PLAN, at("2026-12-13T14:59:00Z")), issueOf(PLAN, at("2026-12-13T15:00:00Z")), issueOf(PLAN, at("2026-12-27T14:00:00Z"))]).toEqual([null, "2026-12-14", "2026-12-21"]);
    expect([nextIssue(PLAN, at("2026-12-01T00:00:00Z")), nextIssue(PLAN, MONDAY - 1), nextIssue(PLAN, MONDAY)]).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(nextIssue({ ...PLAN, every: 1 }, MONDAY)).toBe("2026-12-22");
  });
  test("a term: its call, its new extensions or a leader that moved, and nothing from after the week", () => {
    expect(termNews(idx, "quiet", W)).toBeNull();
    expect(termNews(idx, "nobody", W)).toBeNull();
    expect(termNews(idx, "loud", W)).toMatchObject({ was: "W", call: "G", entrants: { before: 3, after: 4 }, leader: { before: 100, after: 900 } });
    expect(termNews(idx, "fresh", W)).toMatchObject({ was: null, call: "S" });
  });
  test("an extension: users that moved enough, what changed on its page, and leaving the store", () => {
    expect(itemNews(item(), W)).toBeNull();
    // three users more are a third of nine, and no news
    expect(itemNews(item({ readings: [{ day: "2026-12-10", users: 9 }, { day: "2026-12-20", users: 12 }] }), W)).toBeNull();
    expect(itemNews(item({ readings: [{ day: "2026-12-10", users: 1000 }, { day: "2026-12-20", users: 900 }] }), W)!.moved).toEqual({ before: 1000, after: 900 });
    expect(itemNews(item({ gone: "2026-12-15" }), W)!.gone).toBe(true);
    expect(itemNews(item({ gone: "2026-12-10" }), W)).toBeNull();
    const c = (day: string, before: string, after: string) => ({ day, kind: "version" as const, before, after });
    expect(itemNews(item({ changes: [c("2026-12-15", "1", "2"), c("2026-12-17", "2", "3")] }), W)!.changes).toEqual([c("2026-12-17", "1", "3")]);
    expect(itemNews(item({ changes: [c("2026-12-15", "1", "2"), c("2026-12-17", "2", "1")] }), W)).toBeNull();
    expect(itemNews(item({ changes: [c("2026-12-21", "1", "2")] }), W)).toBeNull();
  });
  test("the mail says it once, names its sender and can be turned off, in both languages", () => {
    const off = { page: "https://x.test/page?k=1&of=weekly", press: "https://x.test/press?k=1&of=weekly" };
    for (const lang of ["en", "zh"] as const) {
      const m = weeklyMail(lang, W, SAMPLE, { name: "Dana <Works>", address: "1-2-3 Sample" }, off, "2026-12-10");
      expect(m.html).toContain("Dana &lt;Works&gt;");
      for (const s of ["1-2-3 Sample", "support@nichedawn.com", "2026-12-10", off.page]) expect(m.text).toContain(s);
      expect(m.headers).toEqual({ "List-Unsubscribe": `<${off.press}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
      expect(m.html.toLowerCase()).not.toContain("sponsor");
    }
    const one = newsOf({ t: ["loud", "quiet"], i: [] }, idx, [], W);
    expect(weeklyMail("en", W, one, null, off, "2026-12-10").subject).toBe("loud: Watch to Build now, new extensions 3 to 4, biggest one 100 to 900 users");
    expect(weeklyMail("zh", W, one, null, off, "2026-12-10").text).toContain("另外 1 项");
  });
});

/** A site where the scheduled mail can go out, one follower of "loud" and one of "quiet". */
async function ready() {
  const s = site({ RESEND_KEY: "k", DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }) }) }) } as never });
  const loud = s.browser(), quiet = s.browser();
  await loud.byCode("loud@x.test"); await quiet.byCode("quiet@x.test");
  await loud.ask("/api/account/follow", { body: { add: { t: ["loud"], i: [] } } });
  await quiet.ask("/api/account/follow", { body: { add: { t: ["quiet"], i: [] } } });
  for (const b of [loud, quiet]) expect((await b.ask("/api/account/weekly", { body: { on: true } })).status).toBe(200);
  s.raw.exec("UPDATE weekly SET week = '2026-12-14'");
  const plan = (p: MailPlan) => s.raw.exec(`INSERT OR REPLACE INTO settings (key, value, at) VALUES ('weekly-plan', '${JSON.stringify(p)}', 0)`);
  plan(PLAN);
  s.raw.exec(`INSERT INTO settings (key, value, at) VALUES ('weekly', '{"name":"Dana Works","address":"1-2-3 Sample"}', 0)`);
  s.mails.length = 0;
  const out: { to: string[]; subject: string; text: string; headers: Record<string, string>; once: string }[] = [];
  let status = 200;
  const post = (async (_: string, init: RequestInit) => {
    if (status !== 200) return Response.json({ name: "daily_quota_exceeded" }, { status });
    out.push({ ...JSON.parse(String(init.body)), once: (init.headers as Record<string, string>)["Idempotency-Key"] });
    return Response.json({ id: "1" });
  }) as unknown as typeof fetch;
  const read = async <T>() => idx as T;
  return { ...s, loud, quiet, out, plan, answer: (n: number) => { status = n; }, run: (now = MONDAY, env: WeeklyEnv = s.env) => sendWeekly(env, read, now, post) };
}

describe("sending", () => {
  test("only to who has news, once, at the hour that is set, and not after the third day", async () => {
    const s = await ready();
    for (const at of [MONDAY - DAY, MONDAY - HOUR, MONDAY + HOUR]) expect(await s.run(at)).toBe(0);
    expect(await s.run(MONDAY + 3 * DAY)).toBe(0);
    expect(await s.run()).toBe(1);
    expect(s.out.map((m) => m.to)).toEqual([["loud@x.test"]]);
    expect(s.mails).toEqual([]); // none of it through Cloudflare
    expect(await s.run(MONDAY + DAY)).toBe(0);
    expect(s.rows<{ week: string }>("SELECT week FROM weekly").map((r) => r.week)).toEqual(["2026-12-21", "2026-12-21"]);
    expect(s.rows<{ n: number }>("SELECT n FROM feature_uses WHERE feature = 'weekly'")).toEqual([{ n: 1 }]);
  });
  test("nothing goes out without the key, the sender or the feature, nor from staging", async () => {
    const s = await ready();
    expect(await s.run(MONDAY, { ...s.env, RESEND_KEY: undefined })).toBe(0);
    expect(await s.run(MONDAY, staged({ ...s.env, STAGE: "staging" }))).toBe(0);
    const { rules } = await rulesOf(s.env);
    await saveRules(s.env, "x", { ...rules, off: ["weekly"] });
    expect(await s.run()).toBe(0);
    await saveRules(s.env, "x", { ...rules, off: [] });
    s.raw.exec("DELETE FROM settings WHERE key = 'weekly'");
    expect(await s.run()).toBe(0);
    expect(s.out).toEqual([]);
  });
  test("a day's quota used up: the next day goes on, under the same key", async () => {
    const s = await ready();
    s.answer(429);
    expect(await s.run()).toBe(0);
    expect(s.rows("SELECT week FROM weekly WHERE error LIKE '429%'")).toEqual([{ week: "2026-12-14" }]);
    s.answer(200);
    expect(await s.run(MONDAY + DAY)).toBe(1);
    // an address that is refused is not tried again
    const t = await ready();
    t.answer(422);
    expect(await t.run()).toBe(0);
    t.answer(200);
    expect(await t.run(MONDAY + DAY)).toBe(0);
  });
  test("each mail begins where the last one ended, also when the plan changes or one was missed", async () => {
    const s = await ready(), told = () => s.rows<{ week: string }>("SELECT week FROM weekly").map((r) => r.week);
    await s.run();
    s.raw.exec("UPDATE weekly SET every = 3");
    // from 7 days to 3, the next one on Wednesday: it tells about Monday and Tuesday
    s.plan({ every: 3, first: "2026-12-23", hour: 18 });
    expect(await s.run(MONDAY + 2 * DAY)).toBe(0);
    expect(await s.run(MONDAY + 2 * DAY + 9 * HOUR)).toBe(1);
    expect(told()).toEqual(["2026-12-23", "2026-12-23"]);
    expect(s.out[1].text).toContain("21 December to 22 December");
    expect(new Set(s.out.map((m) => m.once)).size).toBe(2);
    // the first mail told about the week, and none of it is in the second
    expect(s.out[0].text).toContain("14 December to 20 December");
    expect(s.out[1].subject).not.toContain("Watch to Build now");
  });
  test("who turned it on at every 7 days never gets it more often", async () => {
    const s = await ready();
    await s.run();
    s.plan({ every: 2, first: "2026-12-23", hour: 9 });
    for (const d of [2, 4, 6]) expect(await s.run(MONDAY + d * DAY)).toBe(0);
    expect(s.rows<{ week: string }>("SELECT week FROM weekly").map((r) => r.week)).toEqual(["2026-12-21", "2026-12-21"]);
    // asking again while it is on changes nothing
    await s.loud.ask("/api/account/weekly", { body: { on: true } });
    expect(s.rows("SELECT 1 FROM weekly WHERE week = '2026-12-21' AND every = 7")).toHaveLength(2);
    await s.run(MONDAY + 8 * DAY);
    expect(s.rows<{ week: string }>("SELECT week FROM weekly").map((r) => r.week)).toEqual(["2026-12-29", "2026-12-29"]);
  });
  test("staging: a button runs the same sending at once, as often as pressed, and only administrators get it", async () => {
    const s = await ready(), boss = s.browser(), now = (b = boss) => b.ask("/api/admin/mail-weekly-now", { body: {} });
    await boss.byCode("boss@x.test");
    expect((await now()).status).toBe(404); // the real site has no such thing
    await boss.ask("/api/account/follow", { body: { add: { t: ["loud"], i: [] } } });
    await boss.ask("/api/account/weekly", { body: { on: true } });
    const read = async <T>() => ({ loud: { [tokyoDay(Date.now() - 9 * DAY)]: idx.loud["2026-12-12"], [tokyoDay(Date.now() - DAY)]: idx.loud["2026-12-18"] } }) as T;
    const env = staged({ ...s.env, STAGE: "staging" }), id = s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'boss@x.test'")[0].id;
    const press = () => weeklyApi(env, { id, name: "", email: "boss@x.test" }, "mail-weekly-now", {}, read, Date.now(), (async () => { throw new Error("not through Resend"); }) as never);
    for (let i = 0; i < 2; i++) {
      s.mails.length = 0;
      // loud@ has news too, but is no administrator; quiet@ has none
      expect(await press()).toMatchObject({ due: 3, sent: 1, page: { failed: 1, trial: true } });
      expect(s.mails.map((m) => m.to)).toEqual([["boss@x.test"]]);
      expect(s.mails[0].subject).toStartWith("[staging] loud: Watch to Build now");
    }
  });
  test("the hourly cron trigger sends it, the daily one does not", async () => {
    const s = await ready(), waits: Promise<unknown>[] = [], ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); } } as unknown as ExecutionContext;
    const { triggers } = Bun.JSONC.parse(await Bun.file("wrangler.jsonc").text()) as { triggers: { crons: string[] } };
    expect(triggers.crons).toHaveLength(2);
    const asked: string[] = [], real = globalThis.fetch;
    s.env.ASSETS = { fetch: async () => Response.json(idx) } as unknown as Fetcher;
    globalThis.fetch = (async (u: RequestInfo | URL) => { asked.push(String(u)); return Response.json({ id: "1" }); }) as typeof fetch;
    await worker.scheduled({ cron: triggers.crons[1], scheduledTime: MONDAY } as ScheduledController, s.env, ctx);
    await Promise.all(waits);
    globalThis.fetch = real;
    expect(asked).toEqual(["https://api.resend.com/emails"]);
  });
  test("the link in the mail turns off this mail alone, and the record goes later", async () => {
    const s = await ready();
    await s.run();
    const press = s.out[0].headers["List-Unsubscribe"].slice(1, -1).replace("https://nichedawn.com", "");
    const anyone = s.browser();
    expect((await anyone.ask(press.replace("&of=weekly", ""), { method: "POST" })).status).toBe(404); // not a key for the other mails
    expect((await anyone.ask(press)).status).toBe(405);
    expect((await anyone.ask(press, { method: "POST", headers: { Origin: "null" } })).status).toBe(200);
    expect(await s.loud.json<AccountPage>("/api/account")).toMatchObject({ weekly: false, mails: true });
    s.raw.exec("UPDATE weekly SET week = '2026-12-14'");
    expect(await s.run()).toBe(0);
    await sweepWeekly(s.db, Date.now() + 30 * DAY);
    expect(s.rows("SELECT 1 FROM weekly")).toHaveLength(2);
    await sweepWeekly(s.db, Date.now() + 41 * DAY);
    expect(s.rows("SELECT 1 FROM weekly")).toHaveLength(1);
    // the account takes the rest with it
    await s.quiet.ask("/api/account/delete", { body: {} });
    expect(s.rows("SELECT 1 FROM weekly")).toHaveLength(0);
  });
});

describe("the pages", () => {
  test("off until asked for, and not to be had while the feature is stopped", async () => {
    const s = site(), b = s.browser();
    await b.byCode("dana@x.test");
    expect((await b.json<AccountPage>("/api/account")).weekly).toBe(false);
    await b.ask("/api/account/weekly", { body: { on: true } });
    // the first one looks back as far as the ones after it, or only to today when the plan starts later than that
    const today = tokyoDay(Date.now()), { weekly, plan } = await b.json<AccountPage>("/api/account"), back = tokyoDay(Date.parse(plan.next) - plan.every * DAY);
    expect([weekly, plan.every]).toEqual([true, 7]);
    expect(s.rows("SELECT week, every FROM weekly")).toEqual([{ week: back < today ? back : today, every: 7 }]);
    await b.ask("/api/account/weekly", { body: { on: false } });
    const { rules } = await rulesOf(s.env);
    await saveRules(s.env, "x", { ...rules, off: ["weekly"] });
    expect((await b.json<AccountPage>("/api/account")).weekly).toBeNull();
    expect((await b.ask("/api/account/weekly", { body: { on: true } })).status).toBe(403);
  });
  test("the administrator sets the sender and gets a sample, also while the feature is stopped", async () => {
    const s = site(), boss = s.browser(), dana = s.browser();
    await dana.byCode("dana@x.test");
    expect((await dana.ask("/api/admin/mail-weekly")).status).toBe(403);
    await boss.byCode("boss@x.test");
    const { rules } = await rulesOf(s.env);
    await saveRules(s.env, "x", { ...rules, off: ["weekly"] });
    expect(await boss.json<AdminWeekly>("/api/admin/mail-weekly")).toMatchObject({ running: false, key: false, sender: null, on: 0, sent: 0, failed: 0, email: "boss@x.test" });
    expect((await boss.ask("/api/admin/mail-weekly-sender", { body: { name: "Dana Works", address: "" } })).status).toBe(400);
    expect((await boss.json<AdminWeekly>("/api/admin/mail-weekly-sender", { body: { name: "Dana Works", address: "1-2-3 Sample" } })).sender).toEqual({ name: "Dana Works", address: "1-2-3 Sample" });
    // who it is stays out of the log
    expect(JSON.stringify(s.rows("SELECT * FROM admin_log"))).not.toContain("Sample");
    // when it goes out
    const today = tokyoDay(Date.now()), soon = tokyoDay(Date.now() + 2 * DAY), set = (b: object) => boss.ask("/api/admin/mail-weekly-plan", { body: { every: 7, first: soon, hour: 9, ...b } });
    for (const bad of [{ every: 0 }, { every: 1.5 }, { every: 31 }, { hour: 24 }, { first: tokyoDay(Date.now() - DAY) }, { first: "soon" }, { first: today, hour: 0 }]) expect((await set(bad)).status).toBe(400);
    expect(await (await set({ every: 3, hour: 18 })).json()).toMatchObject({ plan: { every: 3, first: soon, hour: 18 }, room: 300, wait: 0, slower: 0 });
    s.mails.length = 0;
    expect(await boss.json("/api/admin/mail-weekly-sample", { body: {} })).toEqual({ to: "boss@x.test", own: false });
    expect(s.mails.map((m) => [m.to, m.subject.split(":")[0]])).toEqual([[["boss@x.test"], "Sample"], [["boss@x.test"], "样例"]]);
    // with a key it takes the way of the real mail, and says what Resend has against it
    const asked: string[] = [], who = { id: s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'boss@x.test'")[0].id, name: "", email: "boss@x.test" }, none = async <T>(_: string, other: T) => other;
    const sample = (r: () => Response) => weeklyApi({ ...s.env, RESEND_KEY: "k" }, who, "mail-weekly-sample", {}, none as never, Date.now(), (async (_: string, i: RequestInit) => { asked.push(JSON.parse(String(i.body)).to[0]); return r(); }) as never);
    s.mails.length = 0;
    expect(await sample(() => Response.json({ id: "1" }))).toEqual({ to: "boss@x.test", own: false });
    expect([asked, s.mails.length]).toEqual([["boss@x.test", "boss@x.test"], 0]);
    await expect(sample(() => Response.json({ name: "validation_error", message: "The domain is not verified." }, { status: 403 }))).rejects.toThrow("The domain is not verified.");
  });
});
test("the migration adds the feature to the stopped ones and keeps the rest", async () => {
  const { Database } = await import("bun:sqlite"), { readFileSync } = await import("node:fs"), sql = readFileSync("migrations/accounts/0029_weekly_switch.sql", "utf8");
  for (const [was, is] of [[["download"], ["download", "weekly"]], [undefined, ["weekly"]], [["weekly"], ["weekly"]]] as const) {
    const d = new Database(":memory:");
    d.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT, at INTEGER)");
    d.query("INSERT INTO settings VALUES ('rules', ?, 0)").run(JSON.stringify({ on: true, off: was }));
    d.exec(sql);
    expect(JSON.parse((d.query("SELECT value FROM settings").get() as { value: string }).value)).toEqual({ on: true, off: is });
  }
});
