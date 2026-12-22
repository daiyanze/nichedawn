// The form for corrections and removals, from the publisher's side to the administrator's, through the Worker. No network.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { SCHEMA } from "../scripts/d1";
import { ITEMS_SCHEMA } from "../src/backfill";
import { REQUESTS } from "../src/config";
import type { Db } from "../src/items";
import type { AdminHome, AdminRequestDone, AdminRequests, RequestForm, RequestSent } from "../src/me";
import { overdue, sweepRequests } from "../src/requests";
import { site } from "./help/site";

const A = "a".repeat(32), B = "b".repeat(32), LINK = `https://chromewebstore.google.com/detail/tab-saver/${A}`;
function scanDb() {
  const d = new Database(":memory:");
  d.exec(SCHEMA + ITEMS_SCHEMA + `INSERT INTO items (id, name, users) VALUES ('${A}', 'Tab <Saver>', 40), ('${B}', 'Other', 7); INSERT INTO users (id, day, users) VALUES ('${A}', '2026-12-20', 30), ('${A}', '2026-12-21', 40);`);
  const DB = { prepare: (sql: string) => ({ bind: (...v: unknown[]) => ({ all: async () => ({ results: d.query(sql).all(...(v as string[])) }) }) }) } as unknown as Db;
  return { d, DB, ids: () => d.query<{ id: string }, []>("SELECT id FROM items ORDER BY id").all().map((r) => r.id) };
}
const ask = (over: object = {}) => ({ kind: "remove", item: LINK, email: "Pub@x.test", words: "", lang: "en", ...over });
const set = (over: Parameters<typeof site>[0] = {}) => { const db = scanDb(); return { ...db, s: site({ DB: db.DB, ...over }) }; };

describe("the form", () => {
  test("is closed while nobody could read a request, and open to people without a login", async () => {
    for (const over of [{ LOGIN: "off" as const }, { ADMIN_EMAILS: "" }]) {
      const b = set(over).s.browser();
      expect((await b.json<RequestForm>("/api/request")).open).toBe(false);
      expect((await b.ask("/api/request", { body: ask() })).status).toBe(404);
    }
    expect(await set().s.browser().json<RequestForm>("/api/request")).toEqual({ open: true, days: REQUESTS.days, words: REQUESTS.words });
  });
  test("says what is wrong with what was typed, and keeps nothing of it", async () => {
    const { s } = set(), b = s.browser();
    for (const [over, status] of [[{ kind: "x" }, 400], [{ item: "https://x.test/" }, 400], [{ email: "a@b, c@d.com" }, 400], [{ kind: "correct" }, 400], [{ words: "x".repeat(REQUESTS.words + 1) }, 400], [{ item: "c".repeat(32) }, 404]] as [object, number][])
      expect((await b.ask("/api/request", { body: ask(over) })).status).toBe(status);
    expect((await b.ask("/api/request", { body: ask(), headers: { Origin: "https://evil.test" } })).status).toBe(403);
    expect(s.rows("SELECT id FROM requests")).toEqual([]);
  });
  test("mails a link that confirms the address when its button is pressed", async () => {
    const { s } = set(), b = s.browser();
    expect(await b.json<RequestSent>("/api/request", { body: ask() })).toEqual({ name: "Tab <Saver>", mailed: true });
    expect(s.mails[0].to).toEqual(["pub@x.test"]);
    const key = /confirm=([\w-]+)/.exec(s.mails[0].text)![1];
    expect(s.rows<{ key: string; confirmed: null }>("SELECT key, confirmed FROM requests")[0]).toMatchObject({ confirmed: null });
    expect(JSON.stringify(s.rows("SELECT * FROM requests"))).not.toContain(key);
    expect((await b.ask("/api/request/confirm", { body: { key: "nope" } })).status).toBe(404);
    expect(await b.json<{ name: string }>("/api/request/confirm", { body: { key } })).toEqual({ name: "Tab <Saver>" });
    expect(s.rows<{ confirmed: number }>("SELECT confirmed FROM requests")[0].confirmed).toBeGreaterThan(0);
  });
  test("a mail that does not go out does not lose the request", async () => {
    const { s } = set();
    s.failMail();
    expect(await s.browser().json<RequestSent>("/api/request", { body: ask() })).toMatchObject({ mailed: false });
    expect(s.rows("SELECT id FROM requests")).toHaveLength(1);
  });
  test("one address, and one visitor, can send only so many a day", async () => {
    const { s } = set(), b = s.browser();
    for (let i = 0; i < REQUESTS.perDayPerAddress; i++) expect((await b.ask("/api/request", { body: ask() })).status).toBe(200);
    expect((await b.ask("/api/request", { body: ask() })).status).toBe(429);
    for (let i = REQUESTS.perDayPerAddress; i < REQUESTS.perDayPerVisitor; i++) expect((await b.ask("/api/request", { body: ask({ email: `p${i}@x.test` }) })).status).toBe(200);
    expect((await b.ask("/api/request", { body: ask({ email: "new@x.test" }) })).status).toBe(429);
  });
});

describe("the admin page", () => {
  const start = async (over: object = {}) => {
    const x = set(), boss = x.s.browser();
    await x.s.browser().ask("/api/request", { body: ask(over) });
    await boss.byCode("boss@x.test");
    const { list } = await boss.json<AdminRequests>("/api/admin/requests");
    const act = (what: string, reply = "") => boss.ask(`/api/admin/request-${what}`, { body: { id: list[0].id, reply } });
    return { ...x, boss, list, act };
  };
  test("only an administrator sees the requests", async () => {
    const { s, boss, list } = await start(), ann = s.browser();
    expect(list).toMatchObject([{ kind: "remove", item: A, email: "pub@x.test", state: "open", confirmed: null }]);
    expect(Object.keys(list[0])).not.toContain("key");
    expect((await boss.json<AdminHome>("/api/admin/home")).waiting.requests).toBe(1);
    await ann.byCode("ann@x.test");
    expect((await ann.ask("/api/admin/requests")).status).toBe(403);
    expect((await ann.ask("/api/admin/request-remove", { body: { id: list[0].id } })).status).toBe(403);
  });
  test("removing takes it off the site and sends the reply; putting it back brings every row", async () => {
    const { s, d, ids, act } = await start();
    const done = (await (await act("remove", "Hello,\n\nit is gone.")).json()) as AdminRequestDone;
    expect(done).toMatchObject({ error: null, request: { state: "removed", replied: true, reply: "Hello,\n\nit is gone." } });
    expect(s.mails.at(-1)).toMatchObject({ to: ["pub@x.test"], subject: "Your request about “Tab <Saver>”" });
    expect(ids()).toEqual([B]);
    expect(d.query("SELECT * FROM users").all()).toEqual([]);
    expect((await act("remove")).status).toBe(409);
    expect((await act("undo")).status).toBe(200);
    expect(ids()).toEqual([A, B]);
    expect(d.query("SELECT day, users FROM users ORDER BY day").all()).toEqual([{ day: "2026-12-20", users: 30 }, { day: "2026-12-21", users: 40 }]);
    expect(d.query("SELECT id FROM removed").all()).toEqual([]);
    expect(s.rows<{ what: string }>("SELECT what FROM admin_log ORDER BY at, rowid").map((r) => r.what)).toEqual(["request-remove", "request-undo"]);
  });
  test("a reply that does not go out is said, and the removal stands", async () => {
    const { s, ids, act } = await start();
    s.failMail();
    const done = (await (await act("remove", "Gone.")).json()) as AdminRequestDone;
    expect(done.error).toContain("try later");
    expect(done.request).toMatchObject({ state: "removed", replied: false });
    expect(ids()).toEqual([B]);
  });
  test("declining and correcting change nothing on the site; an unknown act is refused", async () => {
    const { ids, act } = await start({ kind: "correct", words: "wrong name" });
    for (const what of ["constructor", "nothing"]) expect((await act(what)).status).toBe(404);
    for (const [what, state] of [["decline", "declined"], ["correct", "corrected"]]) {
      expect(((await (await act(what)).json()) as AdminRequestDone).request).toMatchObject({ state, reply: null, replied: false });
      expect((await act("undo")).status).toBe(200);
    }
    expect(ids()).toEqual([A, B]);
  });
});

test("an old request is mentioned; handled ones and fingerprints go after their time", async () => {
  const { s, DB, d } = set(), DAY = 86400_000, now = Date.now(), t = Date.now() + REQUESTS.remindDays * DAY + 1000;
  await s.browser().ask("/api/request", { body: ask() });
  expect(await overdue(s.db, now)).toBeNull();
  expect((await overdue(s.db, t))!.title).toBe("1 request is waiting");
  await sweepRequests({ ...s.env, DB }, t);
  expect(s.rows("SELECT visitor, state FROM requests")).toEqual([{ visitor: null, state: "open" }]);
  s.rows(`UPDATE requests SET state = 'removed', done = ${now}`);
  d.exec(`CREATE TABLE IF NOT EXISTS removed (id TEXT PRIMARY KEY, name TEXT, at INTEGER, kept TEXT); INSERT INTO removed VALUES ('${A}', 'x', ${now}, '{}')`);
  await sweepRequests({ ...s.env, DB }, now + (REQUESTS.keepDays + 1) * DAY);
  expect(s.rows("SELECT id FROM requests")).toEqual([]);
  expect(d.query("SELECT id, kept FROM removed").all()).toEqual([{ id: A, kept: null }]);
});
