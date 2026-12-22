// The day's alerts from the Worker's cron trigger, and the test mail of the monitoring page. No network.
import { describe, expect, test } from "bun:test";
import { digest, testMail, type Read } from "../src/digest";
import type { Mail } from "../src/mail";
import { site } from "./help/site";

const NOW = Date.parse("2026-12-22T00:30:00Z"); // 09:30 in Tokyo
const gap = (name: string) => ({ kind: "delisted", term: `${name} tool`, id: name, name, users: 3000, days: null, rating: null, ratings: null });
const files = (days: Record<string, string[]>): Read => async (path, fallback) => {
  if (path === "/data/index/days.json") return Object.fromEntries(Object.keys(days).map((d) => [d, {}])) as typeof fallback;
  const day = /runs\/(.+)\/day/.exec(path)![1];
  return (days[day] ? { day, verdicts: [], gaps: days[day].map(gap) } : fallback) as typeof fallback;
};
function channels(broken = false) {
  const mails: (Mail & { to: string[] })[] = [], slack: string[] = [];
  const env = { SLACK_WEBHOOK_URL: "https://hooks.example/x", ALERT_EMAIL_TO: "a@x.test, b@x.test", EMAIL: { send: async (m: Mail & { to: string[] }) => { if (broken) throw Object.assign(new Error("no"), { code: "E_SENDER_DOMAIN_NOT_AVAILABLE" }); mails.push(m); } } };
  const post = (async (_: unknown, init: RequestInit) => { slack.push(JSON.parse(String(init.body)).text); return new Response("ok", { status: broken ? 500 : 200 }); }) as unknown as typeof fetch;
  return { env, post, mails, slack };
}

describe("the day's alerts", () => {
  test("what is new since the scan before goes over every channel", async () => {
    const c = channels();
    expect(await digest(c.env, files({ "2026-12-19": [], "2026-12-20": ["Old"], "2026-12-22": ["Old", "Fresh"] }), NOW, c.post)).toEqual(["slack", "email"]);
    expect(c.slack[0]).toContain("Fresh");
    expect(c.slack[0]).not.toContain("Old");
    expect(c.mails[0]).toMatchObject({ to: ["a@x.test", "b@x.test"], subject: "Fresh left the store" });
    expect(c.mails[0].text).toContain("https://nichedawn.com/app/day/2026-12-22");
  });
  test("nothing goes out without today's scan, without anything new, or without a channel", async () => {
    const c = channels();
    expect(await digest(c.env, files({ "2026-12-21": ["Fresh"] }), NOW, c.post)).toEqual([]);
    expect(await digest(c.env, files({ "2026-12-21": ["Same"], "2026-12-22": ["Same"] }), NOW, c.post)).toEqual([]);
    expect(await digest({}, async () => { throw new Error("not read"); }, NOW, c.post)).toEqual([]);
    expect([c.mails.length, c.slack.length]).toEqual([0, 0]);
  });
  test("a channel that fails is not counted, and does not stop the other", async () => {
    const c = channels(true);
    expect(await digest(c.env, files({ "2026-12-22": ["Fresh"] }), NOW, c.post)).toEqual([]);
    expect(c.slack).toHaveLength(1);
  });
});

test("the test mail says what is missing", async () => {
  expect(await testMail(channels().env)).toEqual({ to: ["a@x.test", "b@x.test"] });
  expect(await testMail({})).toEqual({ error: "The secret ALERT_EMAIL_TO is not set." });
  expect(await testMail(channels(true).env)).toEqual({ error: "nichedawn.com is not set up yet under Email Sending in Cloudflare." });
  const s = site({ ALERT_EMAIL_TO: "me@x.test" }), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  expect((await ann.ask("/api/admin/test-mail", { body: {} })).status).toBe(403);
  expect(await boss.json<unknown>("/api/admin/test-mail", { body: {} })).toEqual({ to: ["me@x.test"] });
  expect(s.mails.at(-1)!.subject).toBe("Mail works");
  s.failMail();
  expect((await boss.ask("/api/admin/test-mail", { body: {} })).status).toBe(502);
});
