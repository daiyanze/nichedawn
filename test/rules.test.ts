// Who may use what and how often a day, as set on /admin/limits: through the Worker's own fetch, on an in-memory database.
import { describe, expect, test } from "bun:test";
import { PRO, LIMITS } from "../src/config";
import { FEATURES, featuresOf, pageFeatures } from "../src/features";
import type { AdminLimits, AdminUserPage, DayOver, Feature, Limit, Limits, Me, Rules, UsesToday } from "../src/me";
import { byLeft, isLow, leftAt, shareLeft } from "../web/lib/uses";
import { network } from "../src/limit";
import { nextDay, readRules, sweepVisitors } from "../src/rules";
import { site } from "./help/site";

const LIST = "/api/admin/limits";
const open = (over: Partial<Record<Feature, [visitor: Limit, member: Limit, pro?: Limit]>> = {}, on = true): Rules => ({ on, features: Object.fromEntries(FEATURES.map((f) => { const [visitor, member, pro = null] = over[f] ?? [null, null]; return [f, { visitor, member, pro }]; })) as Rules["features"], off: [] });
const ip = (a: string) => ({ headers: { "CF-Connecting-IP": a } });

async function start(rules?: Rules, over: Parameters<typeof site>[0] = { LOGIN: "try" }) {
  const s = site(over), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  const save = async (r: unknown) => boss.ask(LIST, { body: r });
  if (rules) expect((await save(rules)).status).toBe(200);
  return { s, boss, ann, out: s.browser(), save };
}
const status = async (r: Promise<Response>) => (await r).status;

const NONE = { sold: false, left: 0, next: 0, ends: null, costs: PRO.first.pack.costs };

describe("before anything is in force", () => {
  test("nobody is stopped, and uses are counted without who it was", async () => {
    const { s, out, boss } = await start();
    for (let i = 0; i < 5; i++) expect(await status(out.ask("/api/today?secret", ip("9.9.9.9")))).toBe(200);
    expect(await status(out.ask("/feed.xml", { headers: { "User-Agent": "Googlebot/2.1" } }))).toBe(200);
    await s.settle();
    const rows = s.rows<{ visitor: string; feature: string; n: number }>("SELECT * FROM visitor_uses");
    expect(rows.map((r) => [r.feature, r.n])).toEqual([["rows", 5], ["today", 5]]);
    expect(JSON.stringify(rows)).not.toMatch(/9\.9\.9\.9|secret/);
    const p = await boss.json<AdminLimits>(LIST);
    expect([p.rules.on, p.at, p.used.today.visitor]).toEqual([false, null, [[5, 1]]]);
    expect(await out.json<Me>("/api/me")).toMatchObject({ login: "try", closed: ["weekly", "download"], off: ["weekly", "download"], mcpToken: false });
  });
  test("saved numbers that are not in force stop nobody either", async () => {
    const { out } = await start(open({ today: [1, 1], feed: [0, 0] }, false));
    for (let i = 0; i < 3; i++) expect(await status(out.ask("/api/today"))).toBe(200);
    expect(await status(out.ask("/feed.xml"))).toBe(200);
  });
});

describe("in force", () => {
  test("a day's uses: counted by connection without a login and by person with one, and told what comes next", async () => {
    const { s, out, ann, boss } = await start(open({ today: [2, 2, 3] }));
    const read = (who: typeof out, a: string) => who.ask("/api/today", ip(a));
    expect([await status(read(out, "1.1.1.1")), await status(read(out, "1.1.1.1"))]).toEqual([200, 200]);
    const r = await read(s.browser(), "1.1.1.1"), b = (await r.json()) as DayOver;
    expect([r.status, b.feature, b.limit, b.member]).toEqual([429, "today", 2, { limit: 3, days: 7 }]);
    expect(b.resets).toBe(nextDay(Date.now()));
    expect(Number(r.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await status(read(out, "2.2.2.2"))).toBe(200);
    for (let i = 0; i < 3; i++) expect(await status(read(ann, `3.3.3.${i}`))).toBe(200);
    expect(((await (await read(ann, "4.4.4.4")).json()) as DayOver).member).toBeNull();
    for (let i = 0; i < 6; i++) expect(await status(read(boss, "1.1.1.1"))).toBe(200); // an administrator
    await s.settle();
    expect(s.rows<{ limited: number }>("SELECT limited FROM uses WHERE limited > 0")).toEqual([{ limited: 1 }]);
  });
  test("many requests at once cannot pass the limit, and a robot's name does not either", async () => {
    const { out } = await start(open({ today: [3, null] }));
    const got = await Promise.all(Array.from({ length: 10 }, () => status(out.ask("/api/today", { headers: { "User-Agent": "Googlebot/2.1" } }))));
    expect(got.filter((x) => x === 200)).toHaveLength(3);
  });
  test("a use without an answer is given back", async () => {
    const { s, out } = await start(open({ search: [1, null] }));
    for (let i = 0; i < 3; i++) { expect(await status(out.ask("/api/items?q=x"))).toBe(503); await s.settle(); }
  });
  test("closed without a login: a login or a token opens it; closed to all: neither does", async () => {
    const { s, out, ann } = await start(open({ feed: [0, null], today: [0, 0, 0] }));
    const { token } = await ann.json<{ token: string }>("/api/account/token", { body: { name: "t" } });
    const by = { headers: { Authorization: `Bearer ${token}` } };
    expect([await status(out.ask("/feed.xml")), await status(ann.ask("/feed.xml")), await status(s.browser().ask("/feed.xml", by))]).toEqual([401, 200, 200]);
    expect([await status(out.ask("/api/today")), await status(ann.ask("/api/today")), await status(s.browser().ask("/api/today", by))]).toEqual([403, 403, 403]);
    expect((await out.json<Me>("/api/me")).closed).toEqual(["today", "feed"]);
    expect((await ann.json<Me>("/api/me")).closed).toEqual(["today"]);
    expect(await status(out.ask("/app/"))).toBe(200);
  });
  test("whatever is set: an address of no feature needs a login, and the account and the admin pages stay as closed as ever", async () => {
    const { out, ann } = await start(open());
    for (const p of ["/data/names/0.txt", "/data/sitemap.xml", "/api/new-thing", "/api/account"]) expect([p, await status(out.ask(p))]).toEqual([p, 401]);
    expect(await status(out.ask(LIST))).toBe(401);
    expect(await status(ann.ask(LIST))).toBe(403);
    expect(await status(ann.ask(LIST, { body: open() }))).toBe(403);
    expect(await status(out.ask("/feed.xml", { headers: { Authorization: "Bearer nd_wrong" } }))).toBe(401);
  });
  test("a file shared by features is open while one of them is; taking it away is a download", async () => {
    const { out } = await start(open({ ...Object.fromEntries(FEATURES.map((f) => [f, [0, null]])), term: [null, null] }));
    expect(await status(out.ask("/data/index/payoff.json"))).toBe(200);
    expect(await status(out.ask("/data/index/payoff.json", { headers: { "Sec-Fetch-Mode": "navigate" } }))).toBe(401);
    expect(await status(out.ask("/data/record.json"))).toBe(401);
  });
  test("MCP is counted by the tool call, and an instant check made there is a check too", async () => {
    const { s, out } = await start(open({ mcp: [3, null], check: [1, null] }));
    const call = async (name: string, args = {}) => ((await out.json("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } })) as { result: { isError?: boolean; content: { text: string }[] } }).result;
    for (let i = 0; i < 5; i++) expect(await status(out.ask("/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/list" } }))).toBe(200);
    s.rows("INSERT INTO visitor_uses SELECT day, visitor, 'check', 1 FROM visitor_uses");
    await call("list_days");
    s.rows("INSERT INTO visitor_uses SELECT day, visitor, 'check', 1 FROM visitor_uses WHERE feature = 'mcp'");
    const second = await call("check_term", { term: "tab sorter" });
    expect([second.isError, second.content[0].text]).toEqual([true, "That was all for today: 1 a day. It starts again at 00:00 UTC."]);
    // the call that failed counts for neither: two of the three are left
    for (let i = 0; i < 2; i++) expect((await call("list_days")).isError).toBeUndefined();
    expect((await call("list_days")).content[0].text).toContain("3 a day");
  });
});

describe("the settings", () => {
  test("what cannot be is refused, and says why", () => {
    expect(readRules(null)).toContain("not complete");
    expect(readRules({ on: true, features: {} })).toContain("whole number");
    for (const n of [-1, 1.5, "3", LIMITS.most + 1]) expect(readRules(open({ check: [n as number, null] }))).toContain("whole number");
    expect(readRules(open({ check: [5, 4] }))).toContain("Money back cannot end before");
    expect(readRules(open({ check: [null, 4] }))).toContain("Money back cannot end before");
    expect(readRules(open({ check: [1, 5, 4] }))).toContain("cannot go past what Pro");
    expect(readRules(open({ check: [0, 0] }))).toEqual(open({ check: [0, 0] }));
    expect(readRules({ on: false, features: LIMITS.first })).toEqual({ on: false, features: LIMITS.first });
  });
  test("a change is written down, needs this site's page, and goes over LOGIN", async () => {
    const { s, boss, out, save } = await start(undefined, { LOGIN: "on" });
    expect(await status(out.ask("/feed.xml"))).toBe(401);
    expect(await status(boss.ask(LIST, { body: open(), headers: { Origin: "https://evil.test" } }))).toBe(403);
    expect(await status(save({ on: true }))).toBe(400);
    expect(await status(save(open({}, false)))).toBe(200);
    expect(await status(out.ask("/feed.xml"))).toBe(200);
    expect(s.rows("SELECT what, target FROM admin_log")).toEqual([{ what: "limits", target: "off" }]);
  });
  test("the migration with the owner's numbers changes saved settings only, and not whether they are in force", async () => {
    const sql = await Bun.file("migrations/accounts/0013_limits_set.sql").text(), { s, boss, save } = await start();
    s.rows("DELETE FROM settings");
    const run = () => { for (const x of sql.replace(/^--.*$/gm, "").split(";")) if (x.trim()) s.rows(x); };
    run();
    expect(s.rows("SELECT * FROM settings")).toEqual([]);
    for (const on of [true, false]) {
      await save(open({ check: [1, 2] }, on));
      run();
      const now = (await boss.json<AdminLimits>(LIST)).rules;
      expect([now.on, now.features.check, now.features.feed, now.features.record, Object.keys(now.features).length]).toEqual([on, { visitor: 3, member: 10, pro: LIMITS.first.check.pro }, { visitor: 0, member: 100, pro: LIMITS.first.feed.pro }, { visitor: null, member: null, pro: null }, FEATURES.length]);
    }
  });
  test("the migrations end at the settings a new site starts with, whatever was saved", async () => {
    const { s, boss, save } = await start(), saved = open({ check: [1, 2] }, true);
    await save(saved);
    // as it was saved before there was Pro
    for (const f of FEATURES) delete (saved.features[f] as Partial<Limits>).pro;
    delete saved.off;
    s.rows("UPDATE settings SET value = ? WHERE key = 'rules'", JSON.stringify(saved));
    for (const f of ["0013_limits_set", "0014_limits_lower", "0015_limits_lower_again", "0022_pro_lower", "0025_downloads_closed", "0027_download_switch", "0029_weekly_switch", "0031_pages_count", "0035_fewer_pages"]) for (const x of (await Bun.file(`migrations/accounts/${f}.sql`).text()).replace(/^--.*$/gm, "").split(";")) if (x.trim()) s.rows(x);
    expect((await boss.json<AdminLimits>(LIST)).rules).toEqual({ on: true, features: LIMITS.first, off: LIMITS.off });
  });
  test("every feature has a first setting, and every page of the app's rail belongs to one", async () => {
    expect(Object.keys(LIMITS.first).sort()).toEqual([...FEATURES].sort());
    const rail = [...(await Bun.file("web/index.html").text()).matchAll(/href="\/app(\/[\w/]*)?"/g)].map((m) => m[1] || "/").filter((p) => !/^\/(method|account|launch|login|removal|wins)/.test(p));
    expect(rail.length).toBeGreaterThan(8);
    for (const p of rail) expect([p, pageFeatures(p).length > 0]).toEqual([p, true]);
    expect(featuresOf("/data/runs/2026-12-22/day.json")).toContain("reports");
    expect(featuresOf("/constructor")).toEqual([]);
  });
  test("visitors: one IPv6 connection is one, and the counts go after two weeks", async () => {
    expect(network("2001:db8:0:1::5")).toBe(network("2001:0db8:0:1:ffff:1:2:3"));
    expect(network("2001:db8::1")).toBe("2001:db8:0:0");
    expect(network("::1")).toBe("0:0:0:0");
    expect(network("1.2.3.4")).toBe("1.2.3.4");
    const { db, rows } = site();
    rows("INSERT INTO visitor_uses VALUES ('2026-12-01', 'a', 'check', 1), ('2026-12-09', 'a', 'check', 1)");
    await sweepVisitors(db, Date.parse("2026-12-22T05:00:00Z"));
    expect(rows("SELECT day FROM visitor_uses")).toEqual([{ day: "2026-12-09" }]);
  });
});

test("the page of a person: today and two weeks of every feature, next to what they may; saved numbers show before they are in force", async () => {
  const { s, boss, ann, save } = await start(open({ feed: [1, 1, 3], record: [0, 0, 0] }, false));
  await ann.ask("/feed.xml");
  await ann.ask("/feed.xml");
  await s.settle();
  const id = (e: string) => s.rows<{ id: string }>("SELECT id FROM user WHERE email = ?", e)[0].id, page = (e = "ann@x.test") => boss.json<AdminUserPage>(`/api/admin/user?id=${id(e)}`);
  s.rows("INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, 'mcp', 9), (?1, '2020-01-01', 'mcp', 50)", id("ann@x.test"), new Date(Date.now() - 86400_000).toISOString().slice(0, 10));
  const p = await page(), of = (f: Feature) => p.features.find((x) => x.id === f);
  expect(p.features).toHaveLength(FEATURES.length);
  expect(p.features.slice(0, 2)).toEqual([{ id: "feed", n: 2, today: 2, limit: 3 }, { id: "mcp", n: 9, today: 0, limit: null }]);
  expect([p.inForce, of("record")!.limit, p.resets > Date.now()]).toEqual([false, 0, true]);
  await save(open({ feed: [1, 1, 3] }));
  expect((await page()).inForce).toBe(true);
  expect((await page("boss@x.test")).features.every((f) => f.limit === null)).toBe(true);
});

describe("what is left today", () => {
  test("each person reads their own counts next to what they may; an administrator reads what Pro gives", async () => {
    const { ann, boss, out } = await start(open({ today: [0, 1, 3], check: [0, 0, 0] }));
    for (let i = 0; i < 4; i++) await ann.ask("/api/today");
    const u = await ann.json<UsesToday>("/api/account/uses"), of = (f: Feature) => u.features.find((x) => x.id === f);
    expect([u.inForce, u.admin, u.resets, u.features.length]).toEqual([true, false, nextDay(Date.now()), FEATURES.length]);
    expect([of("today"), of("check"), of("term")]).toEqual([{ id: "today", used: 3, limit: 3, most: null }, { id: "check", used: 0, limit: 0, most: LIMITS.caps.check }, { id: "term", used: 0, limit: null, most: null }]);
    const b = await boss.json<UsesToday>("/api/account/uses");
    expect([b.admin, b.features[0]]).toEqual([true, { id: "today", used: 0, limit: 3, most: null }]);
    expect(await status(out.ask("/api/account/uses"))).toBe(401);
  });
  test("a page says what is left of its own features, and nothing to whom nothing stops", () => {
    const u: UsesToday = { features: [{ id: "lists", used: 1, limit: 100, most: null }, { id: "search", used: 9, limit: 10, most: null }, { id: "term", used: 5, limit: null, most: null }], inForce: true, admin: false, pro: false, resets: 0, credits: NONE };
    expect(leftAt("/items", u)).toEqual([{ id: "lists", limit: 100, left: 99 }, { id: "search", limit: 10, left: 1 }]);
    expect(leftAt("/items", u).map(isLow)).toEqual([false, true]);
    expect([leftAt("/term", u), leftAt("/items", { ...u, inForce: false }), leftAt("/items", { ...u, admin: true })]).toEqual([[], [], []]);
  });
  test("a file opened from a link once the downloads are used up leads to the page of the files", async () => {
    const { ann } = await start(open({ download: [0, 0, 1] })), file = (mode: string) => ann.ask("/data/export/terms.csv", { headers: { "Sec-Fetch-Mode": mode } });
    await file("navigate");
    const r = await file("navigate");
    expect([r.status, r.headers.get("Location")]).toEqual([303, "/app/export?over=1"]);
  });
  test("a count set back lets a person who was stopped go on, up to the same limit", async () => {
    const { s, ann, boss } = await start(open({ today: [0, 0, 2] })), id = s.rows<{ id: string }>("SELECT id FROM user WHERE email = 'ann@x.test'")[0].id;
    const read = () => status(ann.ask("/api/today"));
    expect([await read(), await read(), await read()]).toEqual([200, 200, 429]);
    await boss.ask("/api/admin/user-uses", { body: { id, feature: "today", n: 1 } });
    expect([await read(), await read()]).toEqual([200, 429]);
  });
  test("looking at it is no use of anything, and it says while nobody is stopped", async () => {
    const { ann } = await start(open({ today: [1, 1, 1] }, false));
    for (let i = 0; i < 3; i++) await ann.ask("/api/today");
    for (let i = 0; i < 2; i++) await ann.json("/api/account/uses");
    const u = await ann.json<UsesToday>("/api/account/uses");
    expect([u.inForce, u.features.filter((f) => f.used)]).toEqual([false, [{ id: "today", used: 3, limit: 1, most: null }]]);
  });
  test("the smallest share left comes first, a closed feature is left out", () => {
    const l = byLeft([{ id: "today", used: 0, limit: 5, most: null }, { id: "check", used: 9, limit: 10, most: null }, { id: "term", used: 7, limit: 5, most: null }, { id: "feed", used: 1, limit: 0, most: null }, { id: "mcp", used: 1, limit: null, most: null }]);
    expect(l.limited.map((x) => [x.id, x.left])).toEqual([["term", 0], ["check", 1], ["today", 5]]);
    expect(l.free).toEqual(["mcp"]);
  });
  test("the ring beside the name: the mean share left, full for an administrator", () => {
    const u: UsesToday = { inForce: true, admin: false, pro: false, resets: 0, credits: NONE, features: [{ id: "download", used: 1, limit: 1, most: null }, { id: "check", used: 1, limit: 2, most: null }, { id: "terms", used: 0, limit: 5, most: null }, { id: "feed", used: 1, limit: 0, most: null }, { id: "mcp", used: 1, limit: null, most: null }] };
    expect(shareLeft(u)).toBe(0.5);
    expect(shareLeft({ ...u, admin: true })).toBe(1);
    expect(shareLeft({ ...u, features: [] })).toBe(1);
  });
});
