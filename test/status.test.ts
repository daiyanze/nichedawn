// The status page: what a check says, when an outage counts, and what the page and the feed tell. No network.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { health } from "../src/healthz";
import { check, dueDay, look, step, type Now, type Reading } from "../src/status/checks";
import { outages, overall, share, statusFeed, statusPage } from "../src/status/page";
import { TELL, tell } from "../src/status/tell";
import { prepare, read, record, type Bound, type StatusDb } from "../src/status/store";

const T = Date.parse("2026-12-23T06:00:00Z"), MIN = 60_000;
const good: Reading = { site: "up", data: "up", accounts: "up", mcp: "up", scan: "up" };
const dead: Reading = { site: "down", data: "down", accounts: "down", mcp: "down", scan: null };

/** A site that answers; `over` replaces the answer of some addresses. */
const site = (over: Record<string, () => Response> = {}) => async (url: string) => {
  const path = new URL(url).pathname;
  return over[path]?.() ?? (path === "/api/health" ? Response.json({ ok: true, data: true, accounts: true, day: "2026-12-23" }) : path === "/mcp" ? Response.json({}, { status: 401 }) : new Response("<title>Nichedawn</title>"));
};
const H = "https://x.test";

/** The status page's database, on SQLite in memory. */
function db(): StatusDb {
  const s = new Database(":memory:");
  const bound = (sql: string, v: unknown[]): Bound => ({ all: async <R>() => ({ results: s.query(sql).all(...(v as string[])) as R[] }) });
  return { prepare: (sql) => ({ ...bound(sql, []), bind: (...v: unknown[]) => bound(sql, v) }), batch: async (l) => { for (const b of l) await b.all(); } };
}

describe("one check", () => {
  test("a site that answers is up; MCP asking for a token is an answer", async () => expect(await look(H, site(), T)).toEqual(good));
  test("one database that does not answer is that part only", async () => {
    const r = await look(H, site({ "/api/health": () => Response.json({ ok: false, data: false, accounts: true, day: "2026-12-23" }, { status: 503 }) }), T);
    expect(r).toEqual({ ...good, data: "down" });
  });
  test("no answer at all: everything is down, and nothing is known of the data's day", async () => expect(await look(H, async () => { throw new Error("no"); }, T)).toEqual(dead));
  test("an error page, or a page that is not the site's, is down", async () => {
    expect((await look(H, site({ "/app": () => new Response("Nichedawn", { status: 500 }) }), T)).site).toBe("down");
    expect((await look(H, site({ "/": () => new Response("Parked") }), T)).site).toBe("down");
  });
  test("a site too old to know /api/health says nothing about the databases", async () =>
    expect(await look(H, site({ "/api/health": () => Response.json({ error: "Log in" }, { status: 401 }) }), T)).toEqual({ ...good, data: null, accounts: null, scan: null }));
  test("the day's data is due at 10:00 in Tokyo", async () => {
    expect(dueDay(Date.parse("2026-12-23T00:59:00Z"))).toBe("2026-12-22");
    expect(dueDay(Date.parse("2026-12-23T01:00:00Z"))).toBe("2026-12-23");
    expect((await look(H, site(), Date.parse("2026-12-24T01:00:00Z"))).scan).toBe("late");
  });
  test("a failure is asked again, and the second answer counts", async () => {
    let n = 0, waited = 0;
    const flaky = site({ "/": () => (n++ ? new Response("Nichedawn") : new Response("", { status: 502 })) });
    expect(await check(H, flaky, T, async () => { waited++; })).toEqual(good);
    expect(waited).toBe(1);
  });
});

describe("what a check changes", () => {
  const up: Now = { part: "site", state: "up", since: T, at: T, first: null };
  test("one failed check is not told; the next one makes it an incident from the first on", () => {
    const a = step("site", up, "down", T + MIN);
    expect(a).toMatchObject({ now: { state: "up", first: T + MIN }, down: 0, begins: null });
    expect(step("site", a.now, "down", T + 2 * MIN)).toMatchObject({ now: { state: "down", since: T + MIN }, down: 2, begins: T + MIN, ends: false });
    expect(step("site", a.now, "up", T + 2 * MIN)).toMatchObject({ now: { state: "up", first: null, since: T }, down: 0, ends: false });
    expect(step("site", a.now, "down", T + 60 * MIN)).toMatchObject({ now: { state: "up", first: T + 60 * MIN }, down: 0, begins: null });
  });
});

describe("the page", () => {
  /** Ten good minutes, five with everything down, then good again. */
  async function story(tail = 1) {
    const d = db();
    await prepare(d); await prepare(d);
    for (let i = 0; i < 10; i++) await record(d, good, T + i * MIN);
    for (let i = 10; i < 15; i++) await record(d, dead, T + i * MIN);
    for (let i = 15; i < 15 + tail; i++) await record(d, good, T + i * MIN);
    return d;
  }
  test("an outage of several parts is told once, with its length, and counted in the share", async () => {
    const at = T + 15 * MIN, k = await read(await story(), at);
    expect(outages(k.incidents)).toEqual([{ parts: ["site", "data", "accounts", "mcp"], start: T + 10 * MIN, end: at, state: "down" }]);
    expect(k.days.find((x) => x.part === "site")).toMatchObject({ checks: 16, down: 5, late: 0 });
    expect(k.days.find((x) => x.part === "scan")).toMatchObject({ checks: 11, down: 0 });
    const en = statusPage(k, "en", H, at), zh = statusPage(k, "zh", H, at);
    for (const s of ["<h1><i class=\"dot up\"></i>Everything is working</h1>", "Website, Search and lookups, Logging in, and Agent access (MCP) did not work", "2026-12-23 06:10–06:15 UTC, 5 minutes", "68.75% up in 1 day<", "2026-12-23, down for 5 minutes", "100% on time in 1 day<"]) expect(en).toContain(s);
    for (const s of ["一切正常", "网站、搜索和查询、登录、AI 助手接入（MCP）不可用", "06:10–06:15 UTC，5 分钟"]) expect(zh).toContain(s);
    expect(en.match(/class="d[ "]/g)).toHaveLength(90 * 5);
    expect(statusFeed(k, "en", H)).toContain(`<updated>${new Date(at).toISOString()}</updated>`);
  });
  test("while it lasts, and when the checks themselves stop", async () => {
    const d = await story(0), k = await read(d, T + 14 * MIN);
    expect(overall(k, T + 14 * MIN)).toBe("down");
    expect(statusPage(k, "en", H, T + 14 * MIN)).toContain("Since 2026-12-23 06:10 UTC");
    const later = statusPage(k, "en", H, T + 30 * MIN);
    expect(later).toContain("The checks have stopped");
    expect(later).not.toContain('class="state"');
  });
  test("some parts, late data and no checks yet", () => {
    const n = (part: Now["part"], state: Now["state"]): Now => ({ part, state, since: T, at: T, first: null }), k = (...now: Now[]) => ({ now, days: [], incidents: [] });
    expect([overall(k(n("site", "up"), n("data", "down")), T), overall(k(n("site", "up"), n("scan", "late")), T), overall(k(), T)]).toEqual(["some", "late", "none"]);
    expect(statusPage(k(), "en", H, T)).toContain("No checks yet");
  });
  test("a share is never rounded up to 100", () => expect([share(129_600, 0), share(129_600, 1), share(1, 2)]).toEqual(["100", "99.99", "0.00"]));
});

describe("/api/health", () => {
  const ok = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }) }) }) } as never, bad = { prepare: () => ({ bind: () => ({ all: async () => { throw new Error("secret detail"); } }) }) } as never;
  test("says which database does not answer, not why, and keeps the answer a few seconds", async () => {
    const err = console.error;
    console.error = () => {};
    const r = await health({ DB: bad, ACCOUNTS: ok }, async () => "2026-12-23", T);
    console.error = err;
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false, data: false, accounts: true, day: "2026-12-23" });
    expect((await health({ DB: ok }, async () => "2026-12-23", T + 5_000)).status).toBe(503);
    expect(await (await health({ DB: ok }, async () => "2026-12-23", T + 10_000)).json()).toEqual({ ok: true, data: true, day: "2026-12-23" });
  });
});

describe("telling whoever runs the site", () => {
  const on = async () => {
    const d = db(), mails: { subject: string; text: string }[] = [], env = { ALERT_EMAIL_TO: "me@x.test", EMAIL: { send: async (m: { subject: string; text: string }) => { if (off.mail) throw new Error("later"); mails.push(m); } } }, off = { mail: false };
    await prepare(d);
    const at = async (min: number, seen: Reading) => { await record(d, seen, T + min * MIN); await tell(d, env as never, T + min * MIN); return mails.map((m) => m.subject); };
    return { at, mails, off };
  };
  test("once when it is sure, all parts in one mail, and once when it is back", async () => {
    const { at, mails } = await on();
    await at(0, good);
    expect(await at(1, dead)).toEqual([]);
    expect(await at(2, dead)).toEqual(["Nichedawn is down: the website, the extension database, the accounts database, the MCP server"]);
    expect(await at(3, dead)).toHaveLength(1);
    expect(mails[0].text).toContain("since 15:01 in Tokyo");
    expect((await at(12, good))[1]).toStartWith("Nichedawn is back: the website");
    expect(mails[1].text).toContain("the website (down for 11 min)");
    expect(await at(13, good)).toHaveLength(2);
  });
  test("a mail that did not go out is sent with the next check; late data is not an outage", async () => {
    const { at, off } = await on();
    await at(0, { ...good, scan: "late" });
    off.mail = true;
    await at(1, dead);
    expect(await at(2, dead)).toEqual([]);
    off.mail = false;
    expect(await at(3, dead)).toHaveLength(1);
  });
  test("a site that comes and goes does not fill the mailbox", async () => {
    const { at, mails } = await on();
    for (let i = 0; i < 40; i++) { await at(i * 4, dead); await at(i * 4 + 1, dead); await at(i * 4 + 2, good); }
    expect(mails).toHaveLength(TELL.perDay);
  });
});
