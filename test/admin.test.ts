// The admin pages' answers: who gets them, the list, what stands out, and what each button does to the person it is about.
import { describe, expect, test } from "bun:test";
import { ADMIN } from "../src/config";
import type { AdminUserPage, AdminUsers, Me } from "../src/me";
import { site } from "./help/site";

const TODAY = new Date().toISOString().slice(0, 10);

async function start() {
  const s = site(), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  const id = (email: string) => s.rows<{ id: string }>("SELECT id FROM user WHERE email = ?", email)[0].id;
  const uses = (email: string, day: string, web: number) => s.rows("INSERT INTO uses (user_id, day, web, last) VALUES (?, ?, ?, 5) ON CONFLICT DO UPDATE SET web = excluded.web", id(email), day, String(web));
  return { s, boss, ann, id, uses, list: (q = "") => boss.json<AdminUsers>(`/api/admin/users${q}`) };
}

test("only an administrator, logged in in the browser", async () => {
  const { s, boss, ann, id } = await start();
  expect((await s.browser().ask("/api/admin/users")).status).toBe(401);
  expect((await ann.ask("/api/admin/users")).status).toBe(403);
  expect((await ann.ask("/api/admin/user-ban", { body: { id: id("boss@x.test") } })).status).toBe(403);
  const { token } = await boss.json<{ token: string }>("/api/account/token", { body: { name: "t" } });
  expect((await s.browser().ask("/api/admin/users", { headers: { Authorization: `Bearer ${token}` } })).status).toBe(401);
  // off the list, the right is gone the moment the database says so, whatever the cookie still says
  s.env.ADMIN_EMAILS = "";
  s.rows("UPDATE user SET role = 'user' WHERE email = 'boss@x.test'");
  expect((await boss.ask("/api/admin/users")).status).toBe(403);
});

test("the list: newest first, searched by address, and only what is asked for", async () => {
  const { s, list, id } = await start();
  const l = await list();
  expect(l.users.map((u) => u.email).sort()).toEqual(["ann@x.test", "boss@x.test"]);
  expect([l.found, l.all, l.odd]).toEqual([2, 2, 0]);
  expect((await list("?q=ANN")).users.map((u) => u.email)).toEqual(["ann@x.test"]);
  expect((await list("?q=%25")).found).toBe(0); // no wildcard
  expect((await list("?show=admin")).users.map((u) => [u.email, u.state])).toEqual([["boss@x.test", "admin"]]);
  s.rows("UPDATE user SET banned = 1 WHERE id = ?", id("ann@x.test"));
  expect((await list("?show=banned")).users.map((u) => [u.email, u.state])).toEqual([["ann@x.test", "banned"]]);
  expect((await list("?from=2")).users).toEqual([]);
});

test("someone stands out from many times a usual day, and never under the floor", async () => {
  const { list, uses } = await start();
  uses("ann@x.test", TODAY, ADMIN.oddAtLeast - 1);
  expect((await list("?show=odd")).found).toBe(0);
  uses("ann@x.test", TODAY, ADMIN.oddAtLeast);
  const l = await list("?show=odd");
  expect([l.users[0]?.email, l.users[0]?.state, l.users[0]?.today, l.odd]).toEqual(["ann@x.test", "odd", ADMIN.oddAtLeast, 1]);
  // on a site where people usually read a lot, that is not much
  uses("boss@x.test", new Date(Date.now() - 86400_000).toISOString().slice(0, 10), ADMIN.oddAtLeast);
  expect((await list("?show=odd")).found).toBe(0);
});

describe("what the buttons do", () => {
  test("banning ends every login and every token at once, and lifting it lets the person in again", async () => {
    const { s, boss, ann, id } = await start();
    const { token } = await ann.json<{ token: string }>("/api/account/token", { body: { name: "t" } });
    const read = () => s.browser().ask("/data/today.json", { headers: { Authorization: `Bearer ${token}` } });
    expect((await read()).status).toBe(200);
    const after = await boss.json<AdminUserPage>("/api/admin/user-ban", { body: { id: id("ann@x.test") } });
    expect([after.state, after.sessions, after.log[0].what, after.log[0].admin]).toEqual(["banned", 0, "user-ban", "boss@x.test"]);
    expect((await read()).status).toBe(401);
    expect((await ann.ask("/api/account")).status).toBe(401);
    expect((await ann.byCode("ann@x.test")).ok).toBe(false);
    await boss.ask("/api/admin/user-unban", { body: { id: id("ann@x.test") } });
    expect((await read()).status).toBe(200);
    expect((await ann.byCode("ann@x.test")).status).toBe(200);
    expect((await ann.json<Me>("/api/me")).user?.email).toBe("ann@x.test");
  });

  test("today's uses of one feature are set to a number, or all of them to 0, for this person only", async () => {
    const { s, boss, id } = await start(), ann = id("ann@x.test"), yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    for (const [day, f, n] of [[TODAY, "check", 9], [TODAY, "term", 4], [yesterday, "check", 7]] as const) s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, ?, ?)", ann, day, f, String(n));
    s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, 'check', 5)", id("boss@x.test"), TODAY);
    const set = (feature: unknown, n: unknown) => boss.ask("/api/admin/user-uses", { body: { id: ann, feature, n } });
    const of = (u: AdminUserPage, f: string) => { const x = u.features.find((y) => y.id === f)!; return [x.today, x.n]; };
    const one = (await (await set("check", 2)).json()) as AdminUserPage;
    expect([of(one, "check"), of(one, "term"), one.log[0].what]).toEqual([[2, 9], [4, 4], "user-uses:check:2"]);
    expect(of((await (await set("search", 3)).json()) as AdminUserPage, "search")).toEqual([3, 3]); // not used today before
    const none = (await (await set("all", 0)).json()) as AdminUserPage;
    expect([of(none, "check"), of(none, "term"), of(none, "search")]).toEqual([[0, 7], [0, 0], [0, 0]]);
    expect(of(await boss.json<AdminUserPage>(`/api/admin/user?id=${id("boss@x.test")}`), "check")).toEqual([5, 5]);
    for (const [f, n] of [["check", -1], ["check", 1.5], ["check", "3"], ["check", 1e9], ["nothing", 1], ["all", 5], [undefined, 0]]) expect((await set(f, n)).status).toBe(400);
  });

  test("logging out and taking the tokens away touch one person only", async () => {
    const { boss, ann, id, s } = await start();
    await ann.json("/api/account/token", { body: { name: "t" } });
    await boss.json("/api/account/token", { body: { name: "t" } });
    expect((await boss.json<AdminUserPage>("/api/admin/user-tokens", { body: { id: id("ann@x.test") } })).tokens).toBe(0);
    expect((await boss.json<AdminUserPage>("/api/admin/user-logout", { body: { id: id("ann@x.test") } })).sessions).toBe(0);
    expect(s.rows("SELECT * FROM session")).toHaveLength(1);
    expect(s.rows("SELECT * FROM token WHERE kind = 'full'")).toHaveLength(1);
  });

  test("an administrator cannot be banned, a stranger is not found, and another site cannot press a button", async () => {
    const { boss, id } = await start();
    expect((await boss.ask("/api/admin/user-ban", { body: { id: id("boss@x.test") } })).status).toBe(400);
    expect((await boss.ask("/api/admin/user-ban", { body: { id: "nobody" } })).status).toBe(404);
    expect((await boss.ask("/api/admin/user-ban", { body: { id: id("ann@x.test") }, headers: { Origin: "https://evil.test" } })).status).toBe(403);
  });
});

test("the file for a spreadsheet: a name that looks like a formula is only text", async () => {
  const { s, boss } = await start();
  s.rows(`UPDATE user SET name = '=HYPERLINK("http://evil")' WHERE email = 'ann@x.test'`);
  const r = await boss.ask("/api/admin/users.csv"), text = await r.text();
  expect(r.headers.get("Content-Disposition")).toContain(`nichedawn-users-${TODAY}.csv`);
  expect(text).toContain(`ann@x.test,"'=HYPERLINK(""http://evil"")"`);
});

test("what a person uses is counted for them by the feature's name, through a login or a token, before the data needs a login too", async () => {
  for (const LOGIN of ["try", "on"]) {
    const s = site({ LOGIN }), boss = s.browser(), ann = s.browser();
    await boss.byCode("boss@x.test");
    await ann.byCode("ann@x.test");
    const { token } = await ann.json<{ token: string }>("/api/account/token", { body: { name: "t" } });
    await ann.ask("/feed.xml?q=secret");
    await s.browser().ask("/mcp", { headers: { Authorization: `Bearer ${token}` }, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_days", arguments: {} } } });
    if (LOGIN === "try") expect((await s.browser().ask("/feed.xml")).status).toBe(200); // nobody's: only in the site's own counts
    await s.settle();
    const id = String(s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'ann@x.test'")[0].id), page = await boss.json<AdminUserPage>(`/api/admin/user?id=${id}`);
    expect([LOGIN, page.features.filter((f) => f.n).map(({ id, n, today }) => ({ id, n, today })), page.days.map((d) => [d.web, d.token])]).toEqual([LOGIN, [{ id: "feed", n: 1, today: 1 }, { id: "mcp", n: 1, today: 1 }], [[1, 1]]]);
    expect(s.rows("SELECT user_id, day, feature, n FROM feature_uses")).toHaveLength(2);
    expect(JSON.stringify(s.rows("SELECT * FROM feature_uses"))).not.toContain("secret");
  }
});

test("a request the limit stopped is counted for the person who sent it", async () => {
  const s = site({ LIMIT_API: { limit: async () => ({ success: false }) } }), ann = s.browser();
  await ann.byCode("ann@x.test");
  expect((await ann.ask("/api/board?kind=new")).status).toBe(429);
  expect((await s.browser().ask("/api/board?kind=new")).status).toBe(429);
  await s.settle();
  expect(s.rows("SELECT limited, web FROM uses")).toEqual([{ limited: 1, web: 0 }]);
});
