// Following without an account: the list in the address, the extensions from D1 (on an in-memory SQLite) and the feed.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ITEMS_SCHEMA, upsertSql } from "../src/backfill";
import { followAtom, followItems, itemEntries, parseFollow, sortEntries, termEntries } from "../src/follow";
import { limitFor } from "../src/limit";
import type { Db } from "../src/items";
import type { TermIndex } from "../src/types";
import { inPlace, matching, termOf, worthFollowing } from "../web/lib/suggest";
import { zh } from "../web/shell/zh";

const id = (c: string) => c.repeat(32);

function db(): Db & { run(sql: string): void } {
  const d = new Database(":memory:");
  d.exec(ITEMS_SCHEMA);
  return {
    run: (sql) => d.exec(sql),
    prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }),
  };
}

test("the list in the address: cleaned, deduplicated, at most 50 of each", () => {
  const sp = new URLSearchParams(`t=ChatGPT  Dots,chatgpt dots,,<b>&i=${id("a")},nope,${id("b")}`);
  expect(parseFollow(sp)).toEqual({ terms: ["chatgpt dots", "b"], ids: [id("a"), id("b")] });
  const many = new URLSearchParams(`t=${Array.from({ length: 80 }, (_, i) => `t${i}`).join(",")}`);
  expect(parseFollow(many).terms.length).toBe(50);
  expect(limitFor("/follow.xml")).toBe("LIMIT_API");
});

test("followed extensions with their readings, and what changed", async () => {
  const d = db();
  for (const sql of upsertSql([
    [id("a"), "Claude Export to PDF", 1500, 4.6, 80, "productivity/tools", "2026-10-01", "2026-12-01", "a.example", "pub1", "Export chats", "2026-12-20"],
    [id("b"), "Tab Saver", 900, 4.1, 10, "productivity/tools", "2025-01-01", "2026-01-01", null, "pub2", "Save tabs", "2026-12-01"],
  ] as never)) d.run(sql);
  d.run(`DELETE FROM users; INSERT INTO users (id, day, users) VALUES ('${id("a")}','2026-10-20',100),('${id("a")}','2026-12-10',1000),('${id("a")}','2026-12-20',1500),('${id("b")}','2026-12-01',900);
    INSERT INTO items_gone (id, day) VALUES ('${id("b")}','2026-12-15');`);
  const got = await followItems(d, [id("b"), id("a"), id("c")], "2026-12-21");
  expect(got.map((x) => x.id)).toEqual([id("b"), id("a")]);
  // the reading before the window is kept, so the first change in it has a start
  expect(got[1].readings).toEqual([{ day: "2026-10-20", users: 100 }, { day: "2026-12-10", users: 1000 }, { day: "2026-12-20", users: 1500 }]);
  expect(got[0].gone).toBe("2026-12-15");
  const e = sortEntries(itemEntries(got, "2026-12-21"));
  expect(e.map((x) => [x.day, x.title])).toEqual([
    ["2026-12-20", "Claude Export to PDF: +500 users"],
    ["2026-12-15", "Tab Saver: left the store"],
    ["2026-12-10", "Claude Export to PDF: +900 users"],
  ]);
});

test("what changed on a followed extension's page is told with its user counts", async () => {
  const d = db();
  for (const sql of upsertSql([[id("a"), "Tab Keeper", 900, 4.1, 10, "", "2025-01-01", "", null, "pub2", "Keep tabs", "2026-12-20"]] as never)) d.run(sql);
  d.run(`INSERT INTO changes (id, day, kind, before, after) VALUES ('${id("a")}','2026-12-18','name','Tab Saver','Tab Keeper'),('${id("a")}','2026-12-18','version','1.0','1.1'),
    ('${id("a")}','2026-12-19','perms','["storage"]','["storage","tabs"]'),('${id("a")}','2026-10-01','version','0.9','1.0');`);
  const e = sortEntries(itemEntries(await followItems(d, [id("a")], "2026-12-21"), "2026-12-21"));
  expect(e.map((x) => [x.title, x.text])).toEqual([
    ["Tab Keeper: permissions changed", "Added permissions: tabs"], ["Tab Keeper: renamed", "Before: “Tab Saver”"], ["Tab Keeper: version 1.0 to 1.1", ""],
  ]);
  expect(e.map((x) => zh(x.title))).toEqual(["Tab Keeper：权限有变", "Tab Keeper：改了名字", "Tab Keeper：版本 1.0 改为 1.1"]);
});

test("a term's entries: the first check, then only the days that changed", () => {
  const idx: TermIndex = { "chatgpt dots": {
    "2026-12-16": [1, 23, 23, 0, "W", 30], "2026-12-17": [1, 23, 23, 0, "W", 30], "2026-12-18": [2, 90, 64, 0, "S", 0],
  } };
  const e = termEntries(idx, ["chatgpt dots", "never"], "2026-12-21");
  expect(e.map((x) => x.title)).toEqual(["chatgpt dots: first checked, Watch", "chatgpt dots: Watch to Skip, new extensions 1 to 2, biggest 23 to 64 users"]);
  expect(e[1].text).toBe("Now Skip, 2 new extensions, the biggest at 64 users.");
  expect(termEntries(idx, ["chatgpt dots"], "2026-12-21", 3).length).toBe(1);
  const xml = followAtom(sortEntries(e), "https://n.example", "https://n.example/follow.xml?t=chatgpt%20dots");
  expect(xml).toContain("<title>chatgpt dots: Watch to Skip, new extensions 1 to 2, biggest 23 to 64 users</title>");
  expect(xml).toContain('<link href="https://n.example/app/term?t=chatgpt%20dots"/>');
  expect(xml).toContain("<updated>2026-12-18T08:00:00+09:00</updated>");
});

test("the new lines read in Chinese", () => {
  expect(zh("Following")).toBe("关注");
  expect(zh("Copy feed address")).toBe("复制订阅地址");
  expect(zh("3 terms, 12 extensions")).toBe("3 个词，12 个插件");
  expect(zh("chatgpt dots: Watch to Skip, new extensions 1 to 2, biggest 23 to 64 users")).toBe("chatgpt dots：观察变跳过，新插件 1 到 2，最大 23 到 64 用户");
  expect(zh("chatgpt dots: first checked, Watch")).toBe("chatgpt dots：首次检查，观察");
  expect(zh("Now Skip, 2 new extensions, the biggest at 64 users.")).toBe("现在是跳过，2 个新插件，最大的 64 用户。");
  expect(zh("Muse from Meta: +200,000 users")).toBe("Muse from Meta：+200,000 用户");
  expect(zh("800,000 on 2026-12-14 to 1,000,000 on 2026-12-21.")).toBe("从 2026-12-14 的 800,000 到 2026-12-21 的 1,000,000。");
});

test("the terms offered: worth a look when nothing is typed, else what matches, never one already followed", () => {
  const days = (users: number[], call = "S", big = 0, entrants = 2) => Object.fromEntries(users.map((u, i) => [`2026-12-${20 + i}`, [entrants, u, u, big, call, 0]])) as TermIndex[string];
  const idx: TermIndex = { "muse export": days([10, 20, 90]), "gpt-6.1": days([10, 20, 60]), "export muse chats": days([500, 500, 500]), taken: days([1, 2, 20000], "S", 1), "called today": { "2026-12-22": [1, 3, 3, 0, "W", 0] },
    "seen twice": { "2026-12-21": [1, 1, 1, 0, "S", 0], "2026-12-22": [1, 900, 900, 0, "S", 0] }, old: { "2026-12-01": [1, 5, 5, 0, "G", 0] } };
  expect(worthFollowing(idx, [], 9).map((x) => [x.term, x.gain])).toEqual([["called today", 0], ["muse export", 80], ["gpt-6.1", 50]]);
  expect(worthFollowing(idx, ["gpt 6.1"], 2).map((x) => x.term)).toEqual(["called today", "muse export"]);
  expect(worthFollowing({}, [], 9)).toEqual([]);
  // a first extension that is already big gained nothing yet, and a big one that left is no gain
  expect(worthFollowing({ first: { ...days([0, 3000, 3000, 3000]), "2026-12-20": [0, 0, 0, 0, "S", 0] }, left: { ...days([10, 1e6, 1e6, 1000]), "2026-12-21": [2, 1e6, 1e6, 1, "S", 0] } }, [], 9)).toEqual([]);
  // the one followed gives its place to the next, and the others stay
  const best = worthFollowing(idx, ["called today"], 9);
  expect(inPlace(worthFollowing(idx, [], 9), [], 2).map((x) => x.term)).toEqual(["called today", "muse export"]);
  expect(inPlace(best, ["called today", "muse export"], 2).map((x) => x.term)).toEqual(["gpt-6.1", "muse export"]);
  expect(inPlace(best, ["called today", "muse export", "gpt-6.1"], 3).map((x) => x.term)).toEqual(["muse export", "gpt-6.1"]);
  expect(matching(idx, " Muse", [], 9).map((x) => x.term)).toEqual(["muse export", "export muse chats"]);
  expect(matching(idx, "xpor", ["muse export"], 9).map((x) => x.term)).toEqual(["export muse chats"]);
  expect([matching(idx, "?", [], 9), matching({}, "a", [], 9)]).toEqual([[], []]);
  expect(["  GPT-6.1 usage", "词", "a", "a b c d e f g"].map(termOf)).toEqual(["gpt 6.1 usage", null, null, null]);
  expect(zh("+3,000 users")).toBe("+3,000 用户");
});
