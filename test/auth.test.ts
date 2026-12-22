// Logging in, sessions, tokens and the account page, through the Worker's own fetch, on an in-memory database. No network:
// Google and GitHub are answered by the test.
import { afterEach, describe, expect, test } from "bun:test";
import { getMigrations } from "better-auth/db/migration";
import { sweep } from "../src/account";
import { auth } from "../src/auth";
import type { AccountPage, Me } from "../src/me";
import { LOGIN } from "../src/config";
import worker, { type Env } from "../src/index";
import { random } from "../src/tokens";
import { accountsDb } from "./help/accounts";

const SITE = "https://x.test";
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

/** A site with accounts, the mails it sent, and a way to ask it things as one browser. */
function site(over: Partial<Env> = {}) {
  const a = accountsDb(), mails: { to: string[]; subject: string; text: string }[] = [];
  const env = {
    LOGIN: "on", ACCOUNTS: a.db, AUTH_SECRET: "s".repeat(40), RESEND_API_KEY: "re_x", LOGIN_EMAIL_FROM: "login@x.test", ADMIN_EMAILS: "Boss@x.test",
    LOGIN_GOOGLE_ID: "g", LOGIN_GOOGLE_SECRET: "gs", LOGIN_GITHUB_ID: "h", LOGIN_GITHUB_SECRET: "hs",
    ASSETS: { fetch: async (r: Request) => (r.url.endsWith("/feed.json") ? Response.json([]) : r.url.endsWith("/days.json") ? Response.json({ "2026-12-22": { new: 9, gone: 2, checked: 30, go: 1, ids: 400 } }) : new URL(r.url).pathname.startsWith("/data/") ? Response.json({ path: new URL(r.url).pathname }) : new Response("<html>shell</html>", { headers: { "Content-Type": "text/html" } })) } as unknown as Fetcher,
    ...over,
  } as Env;
  let mailStatus = 200;
  const people = new Map<string, { id: string; email: string; verified: boolean }>();
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    const url = i instanceof Request ? i.url : String(i), h = new Headers(init?.headers ?? (i instanceof Request ? i.headers : undefined));
    if (url === "https://api.resend.com/emails") { mails.push(JSON.parse(String(init!.body))); return Response.json({}, { status: mailStatus }); }
    const who = people.get((h.get("Authorization") ?? "").replace(/^Bearer /i, ""));
    if (url.includes("login/oauth/access_token")) return Response.json({ access_token: new URLSearchParams(String(init?.body ?? (await (i as Request).text()))).get("code"), token_type: "bearer", scope: "user:email" });
    if (url.includes("api.github.com/user/emails")) return Response.json([{ email: who!.email, primary: true, verified: who!.verified }]);
    if (url.includes("api.github.com/user")) return Response.json({ id: who!.id, login: "gh", name: "Dana", email: null, avatar_url: "" });
    throw new Error(`the test did not expect ${url}`);
  }) as typeof fetch;
  const waits: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as unknown as ExecutionContext;
  function browser() {
    const jar = new Map<string, string>();
    const ask = async (path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
      const headers: Record<string, string> = { Origin: SITE, ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}), ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), ...init.headers };
      const r = await worker.fetch(new Request(path.startsWith("http") ? path : SITE + path, { method: init.method ?? (init.body !== undefined ? "POST" : "GET"), headers, body: init.body !== undefined ? JSON.stringify(init.body) : undefined }), env, ctx);
      for (const c of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)!; if (!v || /max-age=0/i.test(c)) jar.delete(k); else jar.set(k, v); }
      return r;
    };
    const json = async <T>(path: string, init?: Parameters<typeof ask>[1]) => (await ask(path, init)).json() as Promise<T>;
    const byCode = async (email: string) => {
      const sent = await ask("/api/auth/code", { body: { email } });
      if (!sent.ok) return sent;
      return ask("/api/auth/sign-in/email-otp", { body: { email, otp: /\d{6}/.exec(mails.at(-1)!.text)![0] } });
    };
    const byGithub = async (p: { id: string; email: string; verified: boolean }, to = "/api/auth/sign-in/social") => {
      const code = random(12);
      people.set(code, p);
      const { url } = await json<{ url: string }>(to, { body: { provider: "github", callbackURL: "/app", errorCallbackURL: "/app/login" } });
      return ask(`/api/auth/callback/github?code=${code}&state=${encodeURIComponent(new URL(url).searchParams.get("state")!)}`);
    };
    return { ask, json, byCode, byGithub, jar };
  }
  return { env, ...a, mails, browser, settle: () => Promise.all(waits), failMail: () => { mailStatus = 500; } };
}

test("the migrations are the tables the installed Better Auth wants", async () => {
  const { db } = accountsDb();
  const m = await getMigrations(auth({ ACCOUNTS: db, AUTH_SECRET: "s".repeat(40) }, SITE).options);
  expect(m.toBeCreated).toEqual([]);
  expect(m.toBeAdded).toEqual([]);
});

describe("the switch", () => {
  test("off, or without its database or key: the data is open, there is no login, and the account addresses stay shut", async () => {
    for (const over of [{ LOGIN: "off" }, { LOGIN: undefined }, { ACCOUNTS: undefined }, { AUTH_SECRET: undefined }] as Partial<Env>[]) {
      const b = site(over).browser();
      expect((await b.ask("/data/today.json")).status).toBe(200);
      expect(await b.json<Me>("/api/me")).toEqual({ login: "off", ways: [], user: null });
      expect((await b.ask("/api/auth/code", { body: { email: "a@x.test" } })).status).toBe(404);
      expect((await b.ask("/api/account")).status).toBe(401);
      expect((await b.ask("/api/admin/users")).status).toBe(401);
    }
  });
  test("try: people can log in, and the data stays open", async () => {
    const b = site({ LOGIN: "try" }).browser();
    expect((await b.ask("/data/today.json")).status).toBe(200);
    expect((await b.byCode("a@x.test")).status).toBe(200);
    expect((await b.json<Me>("/api/me")).user?.email).toBe("a@x.test");
  });
  test("on: no data without a login; the shell and /api/me answer anyone", async () => {
    const b = site().browser();
    const r = await b.ask("/data/today.json");
    expect(r.status).toBe(401);
    expect(await r.json()).toMatchObject({ login: true });
    expect((await b.ask("/app/terms")).status).toBe(200);
    expect(await b.json<Me>("/api/me")).toEqual({ login: "on", ways: ["google", "github", "email"], user: null, scan: { day: "2026-12-22", new: 9, gone: 2, checked: 30, go: 1, ids: 400 } });
  });
  test("only the ways that have their keys are offered", async () => {
    expect((await site({ LOGIN_GOOGLE_SECRET: undefined, RESEND_API_KEY: undefined }).browser().json<Me>("/api/me")).ways).toEqual(["github"]);
  });
});

describe("a code by mail", () => {
  test("logs in, makes the account, and opens the data; each request is counted", async () => {
    const s = site(), b = s.browser();
    expect((await b.byCode("Dana@x.test")).status).toBe(200);
    expect(s.mails[0]).toMatchObject({ to: ["dana@x.test"], from: "login@x.test" } as object);
    expect((await b.json<Me>("/api/me")).user).toMatchObject({ email: "dana@x.test", admin: false });
    expect((await b.ask("/data/today.json")).status).toBe(200);
    await b.ask("/data/index/days.json");
    await s.settle();
    expect(s.rows("SELECT web, token FROM uses")).toEqual([{ web: 2, token: 0 }]);
    expect((await b.ask("/api/auth/sign-out", { body: {} })).status).toBe(200);
    expect((await b.ask("/data/today.json")).status).toBe(401);
  });
  test("in Chinese when the page is", async () => {
    const s = site();
    await s.browser().ask("/api/auth/code", { body: { email: "a@x.test", lang: "zh" } });
    expect(s.mails[0].subject).toContain("验证码");
  });
  test("a wrong code is refused, and after a few the right one is dead too", async () => {
    const s = site(), b = s.browser();
    await b.ask("/api/auth/code", { body: { email: "a@x.test" } });
    const code = /\d{6}/.exec(s.mails[0].text)![0], wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < LOGIN.codeTries; i++) expect((await b.ask("/api/auth/sign-in/email-otp", { body: { email: "a@x.test", otp: wrong } })).ok).toBe(false);
    expect((await b.ask("/api/auth/sign-in/email-otp", { body: { email: "a@x.test", otp: code } })).ok).toBe(false);
  });
  test("so many to one address an hour; not an address, not from this site, and a mail that fails say so", async () => {
    const s = site(), b = s.browser();
    for (let i = 0; i < LOGIN.codesPerHour; i++) expect((await b.ask("/api/auth/code", { body: { email: "a@x.test" } })).status).toBe(200);
    expect((await b.ask("/api/auth/code", { body: { email: "A@x.test" } })).status).toBe(429);
    expect(s.mails).toHaveLength(LOGIN.codesPerHour);
    expect((await b.ask("/api/auth/code", { body: { email: "nope" } })).status).toBe(400);
    expect((await b.ask("/api/auth/code", { body: { email: "a@x.test\nBcc: b@x.test" } })).status).toBe(400);
    expect((await b.ask("/api/auth/code", { body: { email: "c@x.test" }, headers: { Origin: "https://evil.test" } })).status).toBe(403);
    s.failMail();
    expect((await b.ask("/api/auth/code", { body: { email: "c@x.test" } })).status).toBe(502);
    expect(JSON.stringify(s.rows("SELECT * FROM codes"))).not.toContain("a@x.test");
  });
});

describe("GitHub", () => {
  test("logs in, and joins the account the same proved address already has", async () => {
    const s = site(), b = s.browser();
    const r = await b.byGithub({ id: "7", email: "dana@x.test", verified: true });
    expect([r.status, r.headers.get("Location")]).toEqual([302, "/app"]);
    expect((await b.json<Me>("/api/me")).user?.name).toBe("Dana");
    await s.browser().byCode("dana@x.test");
    expect(s.rows("SELECT id FROM user")).toHaveLength(1);
  });
  test("an address GitHub has not checked makes no account", async () => {
    const s = site(), b = s.browser();
    const r = await b.byGithub({ id: "8", email: "victim@x.test", verified: false });
    expect(r.headers.get("Location")).toContain("/app/login?error=");
    expect(s.rows("SELECT id FROM user")).toEqual([]);
    expect((await b.json<Me>("/api/me")).user).toBeNull();
  });
  test("Better Auth's other addresses are closed", async () => {
    const b = site().browser();
    await b.byCode("a@x.test");
    for (const p of ["/api/auth/admin/list-users", "/api/auth/get-session", "/api/auth/list-sessions", "/api/auth/error"]) expect((await b.ask(p)).status).toBe(404);
    for (const p of ["/api/auth/admin/set-role", "/api/auth/email-otp/send-verification-otp", "/api/auth/sign-up/email", "/api/auth/update-user", "/api/auth/delete-user"]) expect((await b.ask(p, { body: {} })).status).toBe(404);
  });
});

describe("administrators and bans", () => {
  test("an address in ADMIN_EMAILS is one from its first login, or from the next when it was added later", async () => {
    const s = site(), b = s.browser();
    await b.byCode("boss@x.test");
    expect((await b.json<Me>("/api/me")).user?.admin).toBe(true);
    const c = s.browser();
    await c.byCode("later@x.test");
    expect((await c.ask("/api/admin/users")).status).toBe(403);
    s.env.ADMIN_EMAILS = "later@x.test";
    const t = site({ ACCOUNTS: s.env.ACCOUNTS, ADMIN_EMAILS: "later@x.test" });
    await t.browser().byCode("later@x.test");
    expect(s.rows("SELECT role FROM user WHERE email = 'later@x.test'")).toEqual([{ role: "admin" }]);
  });
  test("a banned person cannot log in, and their token stops", async () => {
    const s = site(), b = s.browser();
    await b.byCode("a@x.test");
    const { token } = await b.json<{ token: string }>("/api/account/token", { body: { name: "Claude" } });
    const viaToken = () => s.browser().ask("/api/none", { headers: { Authorization: `Bearer ${token}` } });
    expect((await viaToken()).status).toBe(404);
    s.raw.exec("UPDATE user SET banned = 1; DELETE FROM session");
    expect((await viaToken()).status).toBe(401);
    expect((await b.ask("/api/account")).status).toBe(401);
    expect((await s.browser().byCode("a@x.test")).ok).toBe(false);
  });
});

test("the daily sweep drops old codes, dead logins and old counts, and leaves the rest", async () => {
  const s = site(), b = s.browser();
  await b.byCode("a@x.test");
  await b.ask("/data/today.json");
  await s.settle();
  await sweep(s.db);
  expect(["codes", "session", "uses"].map((t) => s.rows(`SELECT * FROM ${t}`).length)).toEqual([1, 1, 1]);
  await sweep(s.db, Date.now() + 500 * 86400_000);
  expect(["codes", "session", "uses", "verification"].map((t) => s.rows(`SELECT * FROM ${t}`).length)).toEqual([0, 0, 0, 0]);
  expect(s.rows("SELECT * FROM user")).toHaveLength(1);
});

describe("tokens and the account page", () => {
  test("a token reads the data and MCP, not the account; it is kept as a hash, and stops when revoked", async () => {
    const s = site(), b = s.browser(), out = s.browser();
    await b.byCode("a@x.test");
    const { token, row } = await b.json<{ token: string; row: { id: string } }>("/api/account/token", { body: { name: "  Claude   Code " } });
    const h = { Authorization: `Bearer ${token}` };
    expect((await out.ask("/data/today.json", { headers: h })).status).toBe(200);
    expect((await out.ask("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "ping" }, headers: h })).status).toBe(200);
    expect((await out.ask("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "ping" } })).status).toBe(401);
    // an app that takes an address only; the data does not take a token this way
    expect((await out.ask(`/mcp?k=${token}`, { body: { jsonrpc: "2.0", id: 1, method: "ping" } })).status).toBe(200);
    expect((await out.ask(`/data/today.json?k=${token}`)).status).toBe(401);
    expect((await out.ask("/api/account", { headers: h })).status).toBe(401);
    expect(JSON.stringify(s.rows("SELECT * FROM token"))).not.toContain(token);
    const page = await b.json<AccountPage>("/api/account");
    expect(page.tokens).toMatchObject([{ name: "Claude Code", tail: token.slice(-4) }]);
    expect(page.tokens[0].used).toBeGreaterThan(0);
    await b.ask("/api/account/token-revoke", { body: { id: row.id } });
    expect((await out.ask("/data/today.json", { headers: h })).status).toBe(401);
    // a dead token is not made up for by a good cookie
    expect((await b.ask("/data/today.json", { headers: h })).status).toBe(401);
    await s.settle();
    expect(s.rows("SELECT token FROM uses")).toEqual([{ token: 3 }]);
  });
  test("so many tokens at most, and a token needs a name", async () => {
    const b = site().browser();
    await b.byCode("a@x.test");
    expect((await b.ask("/api/account/token", { body: { name: " " } })).status).toBe(400);
    for (let i = 0; i < LOGIN.tokens; i++) expect((await b.ask("/api/account/token", { body: { name: `t${i}` } })).status).toBe(200);
    expect((await b.ask("/api/account/token", { body: { name: "one more" } })).status).toBe(400);
  });
  test("the feed key reads the feeds only, stays the same, and a new one ends the old", async () => {
    const s = site(), b = s.browser(), out = s.browser();
    await b.byCode("a@x.test");
    const { feed } = await b.json<AccountPage>("/api/account");
    expect((await b.json<AccountPage>("/api/account")).feed).toBe(feed);
    expect((await out.ask("/feed.xml")).status).toBe(401);
    expect((await out.ask(`/feed.xml?k=${feed}`)).status).toBe(200);
    expect((await out.ask(`/data/today.json?k=${feed}`)).status).toBe(401);
    expect((await out.ask("/data/today.json", { headers: { Authorization: `Bearer ${feed}` } })).status).toBe(401);
    const fresh = await b.json<{ feed: string }>("/api/account/feed", { body: {} });
    expect(fresh.feed).not.toBe(feed);
    expect((await out.ask(`/feed.xml?k=${feed}`)).status).toBe(401);
    expect((await out.ask(`/feed.xml?k=${fresh.feed}`)).status).toBe(200);
  });
  test("the name, the other devices and the other logins", async () => {
    const s = site(), b = s.browser(), phone = s.browser();
    await b.byGithub({ id: "7", email: "a@x.test", verified: true });
    await phone.byCode("a@x.test");
    expect((await b.ask("/api/account/name", { body: { name: "Dana K" } })).status).toBe(200);
    expect((await b.json<Me>("/api/me")).user?.name).toBe("Dana K");
    const page = await b.json<AccountPage>("/api/account");
    expect(page.linked).toEqual(["github"]);
    expect(page.sessions.map((x) => x.here).sort()).toEqual([false, true]);
    await b.ask("/api/account/session-end", { body: { id: page.sessions.find((x) => !x.here)!.id } });
    expect((await phone.ask("/api/account")).status).toBe(401);
    expect((await b.ask("/api/account/unlink", { body: { way: "github" } })).status).toBe(200);
    expect((await b.json<AccountPage>("/api/account")).linked).toEqual([]);
  });
  test("a change from another site is refused, and one person cannot touch another's tokens", async () => {
    const s = site(), b = s.browser(), c = s.browser();
    await b.byCode("a@x.test");
    await c.byCode("c@x.test");
    expect((await b.ask("/api/account/name", { body: { name: "x" }, headers: { Origin: "https://evil.test" } })).status).toBe(403);
    const { row } = await b.json<{ row: { id: string } }>("/api/account/token", { body: { name: "mine" } });
    await c.ask("/api/account/token-revoke", { body: { id: row.id } });
    expect((await b.json<AccountPage>("/api/account")).tokens).toHaveLength(1);
  });
  test("deleting takes everything along, and asks for a recent login", async () => {
    const s = site(), b = s.browser();
    await b.byCode("a@x.test");
    await b.ask("/api/account/token", { body: { name: "t" } });
    await b.ask("/data/today.json");
    await s.settle();
    s.raw.exec(`UPDATE session SET "createdAt" = '2020-01-01T00:00:00.000Z'`);
    expect(await b.json<object>("/api/account/delete", { body: {} })).toMatchObject({ again: true });
    await b.byCode("a@x.test");
    expect((await b.ask("/api/account/delete", { body: {} })).status).toBe(200);
    for (const t of ["user", "session", "account", "token", "uses"]) expect([t, s.rows(`SELECT * FROM ${t}`)]).toEqual([t, []]);
    expect((await b.json<Me>("/api/me")).user).toBeNull();
  });
});
