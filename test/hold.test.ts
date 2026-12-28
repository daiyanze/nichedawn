// The limits hold when they are pushed: many requests at once, many addresses of one connection, and an accounts database that does not answer.
import { beforeEach, expect, setSystemTime, test } from "bun:test";
import type { AccountsDb } from "../src/auth";
import { LIMITS, LOGIN, REQUESTS } from "../src/config";
import worker, { type Env } from "../src/index";
import { site } from "./help/site";

beforeEach(() => { (globalThis as { caches?: unknown }).caches = { default: { match: async () => undefined, put: async () => {} } }; });
const from = (ip: string) => ({ "CF-Connecting-IP": ip });
const okOf = (rs: Response[]) => rs.filter((r) => r.ok).length;

test("codes asked for at once stop at the limit of an address", async () => {
  const s = site(), b = s.browser();
  const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => b.ask("/api/auth/code", { body: { email: "a@x.test" }, headers: from(`7.7.7.${i}`) })));
  expect([okOf(rs), s.mails.length]).toEqual([LOGIN.codesPerHour, LOGIN.codesPerHour]);
});

test("one IPv6 connection cannot use up everybody's codes", async () => {
  const s = site(), b = s.browser(), rs: Response[] = [];
  for (let i = 0; i < LIMITS.caps.codes; i++) rs.push(await b.ask("/api/auth/code", { body: { email: `u${i}@x.test` }, headers: from(`2001:db8:1:2::${i.toString(16)}`) }));
  expect(okOf(rs)).toBe(LOGIN.codesPerDayPerVisitor);
  expect((await b.ask("/api/auth/code", { body: { email: "real@x.test" }, headers: from("9.9.9.9") })).status).toBe(200);
});

test("a code that could not be mailed is written down as such, and counts", async () => {
  const s = site(), b = s.browser();
  s.failMail();
  expect((await b.ask("/api/auth/code", { body: { email: "a@x.test" } })).status).toBe(502);
  expect(s.rows<{ ok: number; error: string }>("SELECT ok, error FROM codes")).toEqual([{ ok: 0, error: expect.any(String) }]);
});

test("the form for removals holds its limits when many are sent at once", async () => {
  const s = site(), b = s.browser();
  const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => b.ask("/api/request", { body: { kind: "remove", item: "a".repeat(32), email: "a@x.test", lang: "en" }, headers: from(`7.7.7.${i}`) })));
  expect(okOf(rs)).toBe(REQUESTS.perDayPerAddress);
});

test("/api/me asks the accounts database nothing for a visitor while its settings are fresh", async () => {
  const s = site({ STRIPE_SECRET_KEY: "sk" }), real = s.env.ACCOUNTS!, asked: string[] = [];
  s.env.ACCOUNTS = { ...real, prepare: (q: string) => { asked.push(q); return real.prepare(q); } } as AccountsDb;
  const b = s.browser(), settings = () => asked.filter((q) => !q.includes("traffic")).length;
  await b.ask("/api/me");
  const first = settings();
  for (let i = 0; i < 5; i++) expect((await b.ask("/api/me")).status).toBe(200);
  expect(settings()).toBe(first);
});

test("requests the limit per minute stopped look up who sent them once in ten seconds, and count the ones between the next time", async () => {
  const s = site(), ann = s.browser();
  await ann.byCode("ann@x.test");
  s.env.LIMIT_API = { limit: async () => ({ success: false }) };
  for (let i = 0; i < 5; i++) expect((await ann.ask("/api/items?q=x", { headers: from("5.5.5.5") })).status).toBe(429);
  await s.settle();
  expect(s.rows("SELECT limited FROM uses WHERE limited > 0")).toEqual([{ limited: 1 }]);
  try {
    setSystemTime(new Date(Date.now() + 11_000));
    await ann.ask("/api/items?q=x", { headers: from("5.5.5.5") });
    await s.settle();
    expect(s.rows<{ n: number }>("SELECT sum(limited) AS n FROM uses")).toEqual([{ n: 6 }]);
  } finally { setSystemTime(); }
});

test("a Worker that has never read the settings gives out no data, and the rest of the site goes on", async () => {
  const s = site({ LOGIN: "try" }), no = async () => { throw new Error("D1_ERROR: overloaded"); };
  const env = { ...s.env, ACCOUNTS: { prepare: () => ({ bind: () => ({ all: no }), all: no }), batch: no } } as unknown as Env;
  const ctx = { waitUntil: (p: Promise<unknown>) => { p.catch(() => {}); }, passThroughOnException() {} } as unknown as ExecutionContext;
  const ask = async (p: string) => (await worker.fetch(new Request(`https://x.test${p}`), env, ctx)).status;
  for (const p of ["/api/devs", "/api/terms", "/api/board?kind=new", "/data/record.json", "/feed.xml", "/mcp"]) expect([p, await ask(p)]).toEqual([p, 503]);
  for (const p of ["/", "/app", "/manual"]) expect([p, await ask(p)]).not.toEqual([p, 503]);
});
