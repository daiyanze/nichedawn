// The list kept with an account, through the Worker's own fetch, and the followed terms in the day's scan.
import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { termDays, termEntries } from "../src/follow";
import { FOLLOWED_ITEMS_SQL, FOLLOWED_SQL, followedTerms } from "../src/follows";
import type { Followed, Me } from "../src/me";
import { findTerms } from "../src/pipeline";
import { getJson, DirStore } from "../src/store";
import type { TermIndex } from "../src/types";
import { zh } from "../web/shell/zh";
import { site } from "./help/site";

const id = (c: string) => c.repeat(32);
const FOLLOW = "/api/account/follow";

describe("the list of an account", () => {
  test("is the same on every device; two devices do not undo each other", async () => {
    const s = site({ LOGIN: "try" }), a = s.browser(), b = s.browser();
    await a.byCode("a@x.test");
    await b.byCode("a@x.test");
    // a list comes newest first and stays so; what is no term or id is dropped
    expect(await a.json<Followed>(FOLLOW, { body: { add: { t: ["Muse  Export", "chatgpt dots", "?", 3], i: [id("a"), "nope"] } } })).toEqual({ t: ["muse export", "chatgpt dots"], i: [id("a")] });
    expect((await b.json<Followed>(FOLLOW, { body: { add: { i: [id("b")] } } })).i).toHaveLength(2);
    expect((await a.json<Followed>(FOLLOW, { body: { drop: { t: ["muse export"] } } })).i).toHaveLength(2);
    expect((await b.json<Me>("/api/me")).user!.follows.t).toEqual(["chatgpt dots"]);
    // adding again changes nothing
    expect((await b.json<Followed>(FOLLOW, { body: { add: { t: ["chatgpt dots"] } } })).t).toEqual(["chatgpt dots"]);
  });
  test("holds 50 of a kind", async () => {
    const b = site().browser(), terms = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`);
    await b.byCode("a@x.test");
    await b.ask(FOLLOW, { body: { add: { t: terms("a", 45) } } });
    const { t } = await b.json<Followed>(FOLLOW, { body: { add: { t: terms("b", 10) } } });
    expect(t).toHaveLength(50);
    expect(t.filter((x) => x.startsWith("b")).sort()).toEqual(["b0", "b1", "b2", "b3", "b4"]);
  });
  test("is closed to visitors, to tokens and to other sites, and belongs to one person", async () => {
    const s = site({ LOGIN: "try" }), a = s.browser(), b = s.browser();
    const add = { body: { add: { t: ["muse export"] } } };
    expect((await a.ask(FOLLOW, add)).status).toBe(401);
    await a.byCode("a@x.test");
    await b.byCode("b@x.test");
    const { token } = await a.json<{ token: string }>("/api/account/token", { body: { name: "t" } });
    expect((await s.browser().ask(FOLLOW, { ...add, headers: { Authorization: `Bearer ${token}` } })).status).toBe(401);
    expect((await a.ask(FOLLOW, { ...add, headers: { Origin: "https://evil.test" } })).status).toBe(403);
    await a.ask(FOLLOW, add);
    await b.ask(FOLLOW, { body: { drop: { t: ["muse export"] } } });
    expect((await a.json<Me>("/api/me")).user!.follows.t).toEqual(["muse export"]);
    expect((await b.json<Me>("/api/me")).user!.follows).toEqual({ t: [], i: [] });
  });
  test("the scan gets each term once and nothing of who follows it; a banned account's are left out", async () => {
    const s = site(), people = ["a", "b", "c"].map((n) => [s.browser(), `${n}@x.test`] as const);
    for (const [b, mail] of people) await b.byCode(mail);
    await people[0][0].ask(FOLLOW, { body: { add: { t: ["zoom notes"], i: [id("a")] } } });
    await people[1][0].ask(FOLLOW, { body: { add: { t: ["zoom notes", "muse export"] } } });
    await people[2][0].ask(FOLLOW, { body: { add: { t: ["spam"] } } });
    s.raw.exec("UPDATE user SET banned = 1 WHERE email = 'c@x.test'");
    expect(s.rows<object>(FOLLOWED_SQL)).toEqual([{ term: "zoom notes" }, { term: "muse export" }]);
    // the extensions the same way, for the scan to read
    s.raw.exec(`INSERT INTO follows (user_id, kind, key, at) SELECT id, 'i', '${"b".repeat(32)}', 1 FROM user; INSERT INTO follows (user_id, kind, key, at) SELECT id, 'i', '${"d".repeat(32)}', 1 FROM user WHERE email = 'c@x.test'`);
    expect(s.rows<object>(FOLLOWED_ITEMS_SQL)).toEqual([{ item: "b".repeat(32) }, { item: "a".repeat(32) }]);
  });
});

describe("the followed terms of a day", () => {
  const idx: TermIndex = { "gpt-6.1": { "2026-12-20": [1, 1, 1, 0, "S", 0] }, old: { "2026-12-10": [1, 1, 1, 0, "S", 0], "2026-12-22": [1, 1, 1, 0, "S", 0] } };
  test("not twice, not what cannot be checked, and past the cap they take turns", () => {
    expect(followedTerms(["muse export", "gpt 6.1", "gpt-6.1", "x", "a b c d e f g", "zoom"], ["muse  export"], {}, "2026-12-22", 9)).toEqual(["gpt 6.1", "zoom"]);
    // never read first, then the longest ago; today's own reading (a scan run again) does not count
    expect(followedTerms(["gpt 6.1", "old", "never"], [], idx, "2026-12-22", 2)).toEqual(["never", "old"]);
  });
  test("a term is found in the index under another spelling", () => {
    expect(Object.keys(termDays(idx, "gpt 6.1"))).toEqual(["2026-12-20"]);
    expect(termDays(idx, "constructor")).toEqual({});
    expect(termEntries(idx, ["gpt 6.1"], "2026-12-22")).toHaveLength(1);
  });
  test("the scan checks them, and one no extension uses stays out of its files", async () => {
    const store = new DirStore(await mkdtemp(join(tmpdir(), "followed-"))), day = "2026-12-22";
    await store.putText(`snap/${day}.txt`, `${id("a")}\tzoom-notes-saver\n${id("b")}\tweather`);
    const c = { store, fetchText: async () => "", base: "", day, run: "r", followed: ["zoom notes", "my private words"] };
    expect(await findTerms(c, 0)).toMatchObject({ followed: 1, lookups: 1 });
    const t = await getJson<{ terms: string[]; match: Record<string, string[]> }>(store, "tmp/r/terms.json", { terms: [], match: {} });
    expect(t.match["zoom notes"]).toEqual([id("a")]);
    expect(t.terms).not.toContain("my private words");
  });
});

test("the new lines read in Chinese", () => {
  expect(zh("no reading yet")).toBe("还没有数据");
  expect(zh("Your account follows 50 already, 3 from this browser left out")).toBe("账号里已关注 50 个，这个浏览器里的 3 个没有加入");
});
