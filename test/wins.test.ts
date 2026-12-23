// The Wins page: sending an extension in, the administrator's answer, and what everybody then sees. Through the Worker, no network.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readUsers, SCHEMA } from "../scripts/d1";
import { DirStore } from "../src/store";
import { ITEMS_SCHEMA } from "../src/backfill";
import { WINS } from "../src/config";
import type { Db } from "../src/items";
import type { AdminHome, AdminWinDone, AdminWins, MyWins, WinsPage } from "../src/me";
import { evidence, findTerms } from "../src/pipeline";
import { ownExtension, sweepWins, WINS_SQL } from "../src/wins";
import { site } from "./help/site";

const A = "a".repeat(32), B = "b".repeat(32), C = "c".repeat(32), LINK = `https://chromewebstore.google.com/detail/muse-export/${A}`;
function start() {
  const d = new Database(":memory:");
  d.exec(SCHEMA + ITEMS_SCHEMA + `INSERT INTO items (id, name, users, created, read) VALUES ('${A}', 'Muse <Export>', 40, '2026-12-18', '2026-12-19'), ('${B}', 'Old One', 7, '2026-12-01', '2026-12-19'), ('${C}', 'Third', 1, '2026-12-19', '2026-12-19');
    INSERT INTO users (id, day, users) VALUES ('${A}', '2026-12-19', 40), ('${A}', '2026-12-21', 90);
    INSERT INTO judged (day, term, verdict) VALUES ('2026-12-15', 'muse export', 'WATCH'), ('2026-12-17', 'muse export', 'GO'), ('2026-12-20', 'muse export', 'SKIP');`);
  const DB = { prepare: (sql: string) => ({ bind: (...v: unknown[]) => ({ all: async () => ({ results: d.query(sql).all(...(v as string[])) }) }) }) } as unknown as Db;
  const s = site({ DB }), ann = s.browser(), boss = s.browser(), nobody = s.browser();
  const form = (over: object = {}) => ({ item: LINK, term: " Muse  Export", words: "Saves chats", by: "Ann", site: "ann.example", proof: "see the footer", mine: true, lang: "en", ...over });
  const give = (over: object = {}, b = ann) => b.ask("/api/account/win-send", { body: form(over) });
  const act = (what: string, id: string, reply = "") => boss.ask(`/api/admin/win-${what}`, { body: { id, reply } });
  const page = () => nobody.json<WinsPage>("/api/wins"), list = async () => (await boss.json<AdminWins>("/api/admin/wins")).list;
  const login = async () => { await ann.byCode("ann@x.test"); await boss.byCode("boss@x.test"); };
  return { d, s, ann, boss, nobody, give, act, page, list, login };
}

describe("sending one in", () => {
  test("takes a login, a known extension and a term the scan has checked", async () => {
    const t = start();
    expect((await t.give({}, t.nobody)).status).toBe(401);
    await t.login();
    for (const [over, status] of [[{ item: "https://x.test" }, 400], [{ term: "" }, 400], [{ site: "javascript:alert(1)" }, 400], [{ site: "https://a:b@x.test" }, 400], [{ mine: "true" }, 400], [{ words: "x".repeat(WINS.words + 1) }, 400], [{ proof: "x".repeat(WINS.words + 1) }, 400], [{ item: "d".repeat(32) }, 404], [{ term: "never seen" }, 404]] as [object, number][])
      expect([over, (await t.give(over)).status]).toEqual([over, status]);
    expect((await t.ann.ask("/api/account/win-send", { body: {}, headers: { Origin: "https://evil.test" } })).status).toBe(403);
    expect(t.s.rows("SELECT id FROM wins")).toEqual([]);
  });
  test("keeps the first day of the term and the call on it up to the launch, not a later one", async () => {
    const t = start();
    await t.login();
    expect(await (await t.give()).json()).toMatchObject({ list: [{ item: A, term: "muse export", state: "open" }] });
    expect(await t.list()).toMatchObject([{ found: "2026-12-15", said: "GO", saidDay: "2026-12-17", launched: "2026-12-18", site: "https://ann.example/", proof: "see the footer", email: "ann@x.test" }]);
    await t.give({ item: B });
    expect((await t.list()).find((w) => w.item === B)).toMatchObject({ found: "2026-12-15", said: null, saidDay: null });
  });
  test("once each, and only so many a day, also after taking them back", async () => {
    const t = start();
    await t.login();
    expect((await t.give()).status).toBe(200);
    expect((await t.give()).status).toBe(409);
    for (let i = 1; i < WINS.perDay; i++) {
      const [{ id }] = (await t.ann.json<MyWins>("/api/account/wins")).list;
      expect((await t.ann.ask("/api/account/win-withdraw", { body: { id } })).status).toBe(200);
      expect((await t.give()).status).toBe(200);
    }
    expect((await t.give({ item: B })).status).toBe(429);
  });
});

describe("the page", () => {
  test("shows one only after an administrator said yes, without the address or the proof", async () => {
    const t = start();
    await t.login();
    await t.give();
    expect(await t.page()).toEqual({ open: true, list: [], own: null });
    expect((await t.boss.json<AdminHome>("/api/admin/home")).waiting.wins).toBe(1);
    const [{ id }] = await t.list();
    expect((await t.ann.ask("/api/admin/win-show", { body: { id } })).status).toBe(403);
    const done = (await (await t.act("show", id, "Hello,\n\nit is up.")).json()) as AdminWinDone;
    expect(done).toMatchObject({ error: null, list: [{ state: "shown", replied: true }] });
    expect(t.s.mails.at(-1)).toMatchObject({ to: ["ann@x.test"], subject: "“Muse <Export>” on the Wins page" });
    const page = await t.page();
    expect(page.list).toEqual([{ id: A, name: "Muse <Export>", term: "muse export", found: "2026-12-15", said: { call: "GO", day: "2026-12-17" }, launched: "2026-12-18", words: "Saves chats", by: "Ann", site: "https://ann.example/",
      history: [{ day: "2026-12-19", users: 40 }, { day: "2026-12-21", users: 90 }], latest: { day: "2026-12-21", users: 90 }, gone: null }]);
    expect((await t.act("show", id)).status).toBe(409);
    expect((await t.act("constructor", id)).status).toBe(404);
    expect((await t.give()).status).toBe(409);
  });
  test("two people ask for the same one: only one gets it", async () => {
    const t = start();
    await t.login();
    await t.give({ words: "ann's" });
    await t.give({ words: "not theirs" }, t.boss);
    const [x, y] = await t.list();
    expect((await t.act("show", x.id)).status).toBe(200);
    expect((await t.act("show", y.id)).status).toBe(409);
    expect((await t.page()).list).toHaveLength(1);
  });
  test("goes with the author's word, the administrator's, a ban, the account, and a removal from the site", async () => {
    const t = start(), up = async () => (await t.page()).list.length;
    await t.login();
    await t.give();
    const [{ id }] = await t.list();
    await t.act("show", id);
    expect(t.s.rows<object>(WINS_SQL)).toEqual([{ item: A }]);
    await t.act("decline", id, "Down.");
    expect(await up()).toBe(0);
    await t.act("show", id);
    t.s.rows("UPDATE user SET banned = 1 WHERE email = 'ann@x.test'");
    expect([await up(), t.s.rows(WINS_SQL).length]).toEqual([0, 0]);
    t.s.rows("UPDATE user SET banned = 0");
    t.d.exec(`DELETE FROM items WHERE id = '${A}'`);
    expect(await up()).toBe(0);
    t.d.exec(`INSERT INTO items (id, name, users, read) VALUES ('${A}', 'Muse', 40, '2026-12-19')`);
    expect(await up()).toBe(1);
    expect((await t.boss.ask("/api/account/win-withdraw", { body: { id } })).status).toBe(404);
    expect(await t.ann.json<MyWins>("/api/account/win-withdraw", { body: { id } })).toEqual({ list: [] });
    expect(await up()).toBe(0);
    expect(t.s.rows<object>('SELECT words, "by", site, proof FROM wins')).toEqual([{ words: "", by: "", site: "", proof: "" }]);
    expect((await t.act("show", id)).status).toBe(404);
    await t.give({ item: C });
    expect((await t.ann.ask("/api/account/delete", { body: {} })).status).toBe(200);
    expect(t.s.rows("SELECT id FROM wins")).toEqual([]);
  });
  test("what was taken back or declined is deleted after its time", async () => {
    const t = start(), DAY = 86400_000;
    await t.login();
    await t.give();
    await t.act("decline", (await t.list())[0].id);
    await sweepWins(t.s.db, Date.now() + (WINS.keepDays - 1) * DAY);
    expect(t.s.rows("SELECT id FROM wins")).toHaveLength(1);
    await sweepWins(t.s.db, Date.now() + (WINS.keepDays + 1) * DAY);
    expect(t.s.rows("SELECT id FROM wins")).toEqual([]);
  });
});

test("our own extension: nothing without an id, before the store has it, or after it left", async () => {
  const t = start(), db = t.s.env.DB!;
  expect([await ownExtension(db, ""), await ownExtension(db, "e".repeat(32))]).toEqual([null, null]);
  expect(await ownExtension(db, A)).toEqual({ id: A, name: "Muse <Export>", users: 90 });
  t.d.exec(`INSERT INTO items_gone (id, day) VALUES ('${A}', '2026-12-22')`);
  expect(await ownExtension(db, A)).toBeNull();
});

test("the scan reads the ones on the page every day, and their users reach D1", async () => {
  const dir = await mkdtemp(join(tmpdir(), "wins-")), store = new DirStore(dir), day = "2026-12-22";
  await store.putText(`snap/${day}.txt`, `${A}\tsomething-else\n${B}\tweather`);
  const c = { store, fetchText: async () => "", base: "", day, run: "r", wins: [A, C] };
  expect(await findTerms(c, 0)).toMatchObject({ lookups: 1 }); // C is not in the store's list
  await store.putText("tmp/r/lookup/0.json", JSON.stringify({ errors: 0, data: { [A]: { id: A, name: "Muse", users: 120, cat: null, site: null, created: null, rating: null, nr: null } } }));
  await evidence(c, 0, 1, {} as never, []);
  expect((await readUsers(dir, day)).get(A)).toBe(120);
});
