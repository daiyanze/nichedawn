// The weekly mail (src/weeklymail.ts): what counts as news, who gets it and how often, and turning it off.
import { describe, expect, test } from "bun:test";
import { rulesOf, saveRules } from "../src/rules";
import { staged } from "../src/staging";
import type { FollowItem } from "../src/follow";
import type { AccountPage, AdminWeekly } from "../src/me";
import { itemNews, newsOf, SAMPLE, sendWeekly, sweepWeekly, termNews, weeklyApi, weeklyMail, weekOf, type WeeklyEnv } from "../src/weeklymail";
import type { TermIndex } from "../src/types";
import { site } from "./help/site";

const MONDAY = Date.parse("2026-12-21T00:30:00Z"), DAY = 86400_000, W = weekOf(MONDAY);
const ID = "a".repeat(32), OTHER = "b".repeat(32);
const item = (more: Partial<FollowItem> = {}): FollowItem => ({ id: ID, name: "Tab Saver", users: 1000, rating: null, ratings: null, category: null, created: null, updated: null, read: "2026-12-20", gone: null, readings: [{ day: "2026-12-10", users: 1000 }, { day: "2026-12-20", users: 1020 }], changes: [], ...more });
const idx = { quiet: { "2026-12-12": [3, 9, 100, 0, "W", 1], "2026-12-18": [3, 9, 102, 0, "W", 1] }, loud: { "2026-12-12": [3, 9, 100, 0, "W", 1], "2026-12-18": [4, 9, 900, 0, "G", 1], "2026-12-21": [9, 9, 9000, 0, "S", 1] }, fresh: { "2026-12-16": [1, 9, 20, 0, "S", 1] } } as unknown as TermIndex;

describe("what is news", () => {
  test("the week is the Monday to Sunday before, in Tokyo's days", () => {
    expect(W).toEqual({ key: "2026-12-21", from: "2026-12-14", to: "2026-12-20", weekday: 0 });
    // 23:00 UTC on Sunday is Monday morning in Tokyo
    expect(weekOf(Date.parse("2026-12-20T23:00:00Z")).key).toBe("2026-12-21");
    expect(weekOf(Date.parse("2026-12-20T14:00:00Z"))).toMatchObject({ key: "2026-12-14", weekday: 6 });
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

/** A site where the weekly mail can go out, one follower of "loud" and one of "quiet". */
async function ready() {
  const s = site({ RESEND_KEY: "k", DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }) }) }) } as never });
  const loud = s.browser(), quiet = s.browser();
  await loud.byCode("loud@x.test"); await quiet.byCode("quiet@x.test");
  await loud.ask("/api/account/follow", { body: { add: { t: ["loud"], i: [] } } });
  await quiet.ask("/api/account/follow", { body: { add: { t: ["quiet"], i: [] } } });
  for (const b of [loud, quiet]) expect((await b.ask("/api/account/weekly", { body: { on: true } })).status).toBe(200);
  s.raw.exec("UPDATE weekly SET week = '2026-12-14'");
  s.raw.exec(`INSERT INTO settings (key, value, at) VALUES ('weekly', '{"name":"Dana Works","address":"1-2-3 Sample"}', 0)`);
  s.mails.length = 0;
  const out: { to: string[]; subject: string; headers: Record<string, string>; once: string }[] = [];
  let status = 200;
  const post = (async (_: string, init: RequestInit) => {
    if (status !== 200) return Response.json({ name: "daily_quota_exceeded" }, { status });
    out.push({ ...JSON.parse(String(init.body)), once: (init.headers as Record<string, string>)["Idempotency-Key"] });
    return Response.json({ id: "1" });
  }) as unknown as typeof fetch;
  const read = async <T>() => idx as T;
  return { ...s, loud, quiet, out, answer: (n: number) => { status = n; }, run: (now = MONDAY, env: WeeklyEnv = s.env) => sendWeekly(env, read, now, post) };
}

describe("sending", () => {
  test("only to who has news, once a week, and not after Wednesday", async () => {
    const s = await ready();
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
    // the first one is next Monday's
    expect(s.rows("SELECT week FROM weekly")).toEqual([{ week: weekOf(Date.now()).key }]);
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
    expect(await boss.json<AdminWeekly>("/api/admin/mail-weekly")).toEqual({ running: false, key: false, sender: null, on: 0, sent: 0, failed: 0, email: "boss@x.test" });
    expect((await boss.ask("/api/admin/mail-weekly-sender", { body: { name: "Dana Works", address: "" } })).status).toBe(400);
    expect((await boss.json<AdminWeekly>("/api/admin/mail-weekly-sender", { body: { name: "Dana Works", address: "1-2-3 Sample" } })).sender).toEqual({ name: "Dana Works", address: "1-2-3 Sample" });
    // who it is stays out of the log
    expect(JSON.stringify(s.rows("SELECT * FROM admin_log"))).not.toContain("Sample");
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
