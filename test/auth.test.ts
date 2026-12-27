// Logging in, sessions, tokens and the account page, through the Worker's own fetch, on an in-memory database. No network:
// Google and GitHub are answered by the test.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { getMigrations } from "better-auth/db/migration";
import { sweep } from "../src/account";
import { auth, isAdmin } from "../src/auth";
import type { AccountPage, Me } from "../src/me";
import { LOGIN, REFRESH } from "../src/config";
import { mailboxOf } from "../src/mailbox";
import { FEATURES } from "../src/features";
import type { Env } from "../src/index";
import { accountsDb } from "./help/accounts";
import { SITE, site } from "./help/site";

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
      expect((await b.ask("/api/today")).status).toBe(200);
      expect(await b.json<Me>("/api/me")).toEqual({ login: "off", ways: [], user: null });
      expect((await b.ask("/api/auth/code", { body: { email: "a@x.test" } })).status).toBe(404);
      expect((await b.ask("/api/account")).status).toBe(401);
      expect((await b.ask("/api/admin/users")).status).toBe(401);
    }
  });
  test("try: people can log in, and the data stays open", async () => {
    const b = site({ LOGIN: "try" }).browser();
    expect((await b.ask("/api/today")).status).toBe(200);
    expect((await b.byCode("a@x.test")).status).toBe(200);
    expect((await b.json<Me>("/api/me")).user?.email).toBe("a@x.test");
  });
  test("on: no data without a login; the shell and /api/me answer anyone", async () => {
    const b = site().browser();
    const r = await b.ask("/api/today");
    expect(r.status).toBe(401);
    expect(await r.json()).toMatchObject({ login: true });
    expect((await b.ask("/app/terms")).status).toBe(200);
    expect(await b.json<Me>("/api/me")).toEqual({ login: "on", closed: FEATURES, off: [], reread: REFRESH.first, mcpToken: true, trialDays: 7, sold: false, selling: false, sponsoring: false, ways: ["google", "github", "email"], user: null });
  });
  test("only the ways that have their keys are offered", async () => {
    expect((await site({ LOGIN_GOOGLE_SECRET: undefined, EMAIL: undefined }).browser().json<Me>("/api/me")).ways).toEqual(["github"]);
  });
});

describe("a code by mail", () => {
  test("logs in, makes the account, and opens the data; each request is counted", async () => {
    const s = site(), b = s.browser();
    expect((await b.byCode("Dana@x.test")).status).toBe(200);
    expect(s.mails[0]).toMatchObject({ to: ["dana@x.test"], from: { name: "Nichedawn", email: "mail@nichedawn.com" } } as object);
    expect((await b.json<Me>("/api/me")).user).toMatchObject({ email: "dana@x.test", admin: false });
    expect((await b.ask("/api/today")).status).toBe(200);
    await b.ask("/data/index/days.json");
    await s.settle();
    expect(s.rows("SELECT web, token FROM uses")).toEqual([{ web: 2, token: 0 }]);
    expect((await b.ask("/api/auth/sign-out", { body: {} })).status).toBe(200);
    expect((await b.ask("/api/today")).status).toBe(401);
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

describe("one mailbox, one account", () => {
  test("which addresses are the same mailbox", () => {
    for (const [a, b] of [["My.Name+1@Gmail.com", "myname@gmail.com"], ["myname@googlemail.com", "myname@gmail.com"], ["a+b+c@x.test", "a@x.test"], ["m.e@x.test", "m.e@x.test"], ["+a@x.test", "+a@x.test"]]) expect(mailboxOf(a)).toBe(b);
  });
  test("another spelling makes no second account, by code or by GitHub; the first one goes on logging in", async () => {
    const s = site(), taken = async (email: string) => {
      const r = await s.browser().byCode(email);
      expect([r.status, ((await r.json()) as { code: string }).code]).toEqual([409, "MAILBOX_TAKEN"]);
    };
    expect((await s.browser().byCode("my.name+shop@gmail.com")).status).toBe(200);
    // the code goes to the address as it was typed
    expect(s.mails[0].to).toEqual(["my.name+shop@gmail.com"]);
    await taken("myname+1@gmail.com");
    await taken("myname@googlemail.com");
    const g = s.browser(), r = await g.byGithub({ id: "9", email: "myname@gmail.com", verified: true });
    expect(r.headers.get("Location")).toMatch(/\/app\/login\?error=mailbox_taken/i);
    expect((await g.json<Me>("/api/me")).user).toBeNull();
    expect((await s.browser().byCode("my.name+shop@gmail.com")).status).toBe(200);
    expect(s.rows("SELECT email, mailbox FROM user")).toEqual([{ email: "my.name+shop@gmail.com", mailbox: "myname@gmail.com" }]);
    // elsewhere a dot can be another person
    expect((await s.browser().byCode("m.e@x.test")).status).toBe(200);
    expect((await s.browser().byCode("me@x.test")).status).toBe(200);
  });
  test("codes to one mailbox are limited together", async () => {
    const s = site();
    for (let i = 0; i < LOGIN.codesPerHour; i++) expect((await s.browser().ask("/api/auth/code", { body: { email: `a+${i}@x.test` } })).status).toBe(200);
    expect((await s.browser().ask("/api/auth/code", { body: { email: "a@x.test" } })).status).toBe(429);
  });
  test("accounts from before keep working: the migration writes the same key, and the oldest holds a shared one", async () => {
    const { raw, rows } = accountsDb(false), files = readdirSync("migrations/accounts").sort(), run = (f: string) => raw.exec(readFileSync(`migrations/accounts/${f}`, "utf8"));
    files.filter((f) => f < "0009").forEach(run);
    const emails = ["my.name+2@gmail.com", "myname@googlemail.com", "a+b+c@x.test", "m.e@x.test", "+a@x.test", "x@agmail.com"];
    emails.forEach((e, i) => raw.query(`INSERT INTO user (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES (?, '', ?, 1, ?, '')`).run(`u${9 - i}`, e, `2026-12-0${i + 1}`));
    run("0009_mailbox.sql");
    expect(rows<{ mailbox: string | null }>('SELECT mailbox FROM user ORDER BY "createdAt"').map((r) => r.mailbox)).toEqual(emails.map((e, i) => (i === 1 ? null : mailboxOf(e))));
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
  test("an address in ADMIN_EMAILS is one from its first login, or at once when it is added while logged in", async () => {
    const s = site(), b = s.browser();
    await b.byCode("boss@x.test");
    expect((await b.json<Me>("/api/me")).user?.admin).toBe(true);
    const c = s.browser();
    await c.byCode("later@x.test");
    expect((await c.ask("/api/admin/users")).status).toBe(403);
    s.env.ADMIN_EMAILS = "boss@x.test， Later@x.test\n";
    expect((await c.json<Me>("/api/me")).user?.admin).toBe(true);
    expect((await c.ask("/api/admin/users")).status).toBe(200);
    expect(s.rows("SELECT role FROM user WHERE email = 'later@x.test'")).toEqual([{ role: "admin" }]);
  });
  test("the list may be typed any way, and part of an address is not enough", () => {
    for (const list of ["a@x.test,b@x.test", "b@x.test; a@x.test", '"A@x.test"', "Ann <a@x.test>", "b@x.test，a@x.test", "b@x.test\na@x.test"]) expect(isAdmin({ ADMIN_EMAILS: list }, "a@X.test")).toBe(true);
    for (const list of [undefined, "", " , ", "aa@x.test", "a@x.test.example"]) expect([isAdmin({ ADMIN_EMAILS: list }, "a@x.test"), isAdmin({ ADMIN_EMAILS: list }, "x.test")]).toEqual([false, false]);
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
  await b.ask("/feed.xml");
  await s.settle();
  await sweep(s.db);
  expect(["codes", "session", "uses", "feature_uses"].map((t) => s.rows(`SELECT * FROM ${t}`).length)).toEqual([1, 1, 1, 1]);
  await sweep(s.db, Date.now() + 500 * 86400_000);
  expect(["codes", "session", "uses", "feature_uses", "verification"].map((t) => s.rows(`SELECT * FROM ${t}`).length)).toEqual([0, 0, 0, 0, 0]);
  expect(s.rows("SELECT * FROM user")).toHaveLength(1);
});

describe("tokens and the account page", () => {
  test("a token reads the data and MCP, not the account; it is kept as a hash, and stops when revoked", async () => {
    const s = site(), b = s.browser(), out = s.browser();
    await b.byCode("a@x.test");
    const { token, row } = await b.json<{ token: string; row: { id: string } }>("/api/account/token", { body: { name: "  Claude   Code " } });
    const h = { Authorization: `Bearer ${token}` };
    expect((await out.ask("/api/today", { headers: h })).status).toBe(200);
    expect((await out.ask("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "ping" }, headers: h })).status).toBe(200);
    expect((await out.ask("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "ping" } })).status).toBe(401);
    // an app that takes an address only; the data does not take a token this way
    expect((await out.ask(`/mcp?k=${token}`, { body: { jsonrpc: "2.0", id: 1, method: "ping" } })).status).toBe(200);
    expect((await out.ask(`/api/today?k=${token}`)).status).toBe(401);
    expect((await out.ask("/api/account", { headers: h })).status).toBe(401);
    expect(JSON.stringify(s.rows("SELECT * FROM token"))).not.toContain(token);
    const page = await b.json<AccountPage>("/api/account");
    expect(page.tokens).toMatchObject([{ name: "Claude Code", tail: token.slice(-4) }]);
    expect(page.tokens[0].used).toBeGreaterThan(0);
    await b.ask("/api/account/token-revoke", { body: { id: row.id } });
    expect((await out.ask("/api/today", { headers: h })).status).toBe(401);
    // a dead token is not made up for by a good cookie
    expect((await b.ask("/api/today", { headers: h })).status).toBe(401);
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
    expect((await out.ask(`/api/today?k=${feed}`)).status).toBe(401);
    expect((await out.ask("/api/today", { headers: { Authorization: `Bearer ${feed}` } })).status).toBe(401);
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
    await b.ask("/api/account/follow", { body: { add: { t: ["muse export"] } } });
    await b.ask("/api/today");
    await s.settle();
    s.raw.exec(`UPDATE session SET "createdAt" = '2020-01-01T00:00:00.000Z'`);
    expect(await b.json<object>("/api/account/delete", { body: {} })).toMatchObject({ again: true });
    await b.byCode("a@x.test");
    expect((await b.ask("/api/account/delete", { body: {} })).status).toBe(200);
    for (const t of ["user", "session", "account", "token", "uses", "feature_uses", "follows"]) expect([t, s.rows(`SELECT * FROM ${t}`)]).toEqual([t, []]);
    expect((await b.json<Me>("/api/me")).user).toBeNull();
    expect(JSON.stringify(s.rows("SELECT * FROM uses_left"))).not.toContain("a@x.test");
  });
  test("deleting the account and making it again, also with another spelling, goes on with the day's uses", async () => {
    const s = site(), b = s.browser(), day = new Date().toISOString().slice(0, 10);
    const used = () => s.rows("SELECT day, feature, n FROM feature_uses ORDER BY day, feature");
    await b.byCode("a@x.test");
    s.raw.exec(`INSERT INTO feature_uses (user_id, day, feature, n) SELECT id, '${day}', 'check', 7 FROM user; INSERT INTO feature_uses (user_id, day, feature, n) SELECT id, '2026-01-01', 'check', 3 FROM user`);
    for (const again of ["a+2@x.test", "a@x.test"]) {
      expect((await b.ask("/api/account/delete", { body: {} })).status).toBe(200);
      expect(used()).toEqual([]);
      await s.browser().byCode("other@x.test");
      expect(used()).toEqual([]);
      s.raw.exec("DELETE FROM user WHERE email = 'other@x.test'");
      expect((await b.byCode(again)).status).toBe(200);
      expect(used()).toEqual([{ day, feature: "check", n: 7 }]);
      expect(s.rows("SELECT * FROM uses_left")).toEqual([]);
    }
    await b.ask("/api/account/delete", { body: {} });
    await sweep(s.db, Date.now() + 86400_000);
    expect(s.rows("SELECT * FROM uses_left")).toEqual([]);
  });
});
