// Extensions by name or id: the same SQL the Worker runs on D1, here on an in-memory SQLite.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { ITEMS_SCHEMA, upsertSql } from "../src/backfill";
import { change, iconUrl, idIn, ItemError, itemPage, nameTerms, searchItems, words, type Db } from "../src/items";
import { usersChart } from "../web/components/itemchart";
import { zh } from "../web/shell/zh";
import { recentSince } from "../src/namecounts";

const id = (c: string) => c.repeat(32);

function db(): Db & { run(sql: string): void } {
  const d = new Database(":memory:");
  d.exec(ITEMS_SCHEMA);
  return {
    run: (sql) => d.exec(sql),
    prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }),
  };
}

function seeded() {
  const d = db();
  for (const sql of upsertSql([
    [id("a"), "Claude Export to PDF", 12000, 4.6, 80, "productivity/tools", "2026-10-01", "2026-12-01", "a.example", "pub1", "Export chats", "2026-12-19"],
    [id("b"), "Export for Claude", 300, null, null, "productivity/tools", "2026-12-10", "2026-12-11", "", "pub1", "", "2026-12-19"],
    [id("c"), "Tab Sorter", 90000, 4.1, 900, "productivity/workflow", "2020-01-01", "2026-06-01", "", "pub2", "", "2026-12-01"],
    [id("d"), "100% claude_export", "", "", "", "", "2026-12-18", "", "", "", "", "2026-12-19"],
  ])) d.run(sql);
  d.run(`INSERT INTO users (id, day, users) VALUES ('${id("a")}','2026-11-01',4000),('${id("a")}','2026-12-01',9000),('${id("a")}','2026-12-12',11000),('${id("a")}','2026-12-19',12000),('${id("b")}','2026-12-19',300);`);
  d.run(`INSERT INTO items_gone (id, day) VALUES ('${id("c")}','2026-12-10'),('${id("a")}','2026-11-20');`);
  return d;
}

describe("what was typed", () => {
  test("an id, or a store address that ends in one", () => {
    expect(idIn(` ${id("a")} `)).toBe(id("a"));
    expect(idIn(`https://chromewebstore.google.com/detail/claude-export/${id("a")}?hl=en`)).toBe(id("a"));
    expect(idIn(`https://chromewebstore.google.com/detail/${id("a")}`)).toBe(id("a"));
    expect(idIn("claude export")).toBeNull();
    expect(idIn(`https://example.com/detail/x/${id("a")}`)).toBeNull();
  });
  test("words: lower case, five at most, one-letter words dropped from a longer search", () => {
    expect(words("  Claude   EXPORT a ")).toEqual(["claude", "export"]);
    expect(words("x")).toEqual(["x"]);
    expect(words("a b c d e f g").length).toBeLessThanOrEqual(5);
  });
});

describe("search", () => {
  test("every word must be in the name; the biggest come first, those without a count last", async () => {
    const hits = await searchItems(seeded(), "export CLAUDE");
    expect(hits.map((h) => h.id)).toEqual([id("a"), id("b"), id("d")]);
    for (const h of hits) expect(h.read).toMatch(/^\d{4}-\d{2}-\d{2}$/); // the day the count was read
  });
  test("an id finds that extension", async () => {
    expect((await searchItems(seeded(), id("c"))).map((h) => h.name)).toEqual(["Tab Sorter"]);
  });
  test("% and _ are ordinary characters, not wildcards", async () => {
    expect((await searchItems(seeded(), "100%")).map((h) => h.id)).toEqual([id("d")]);
    expect((await searchItems(seeded(), "claude_export")).map((h) => h.id)).toEqual([id("d")]);
  });
  test("too little or too much is refused", async () => {
    expect(searchItems(seeded(), "a")).rejects.toBeInstanceOf(ItemError);
    expect(searchItems(seeded(), "  ")).rejects.toBeInstanceOf(ItemError);
    expect(searchItems(seeded(), "x".repeat(200))).rejects.toBeInstanceOf(ItemError);
  });
});

describe("one extension", () => {
  test("its readings oldest first, the change over a week and a month, and the publisher's others", async () => {
    const p = (await itemPage(seeded(), id("a")))!;
    expect(p.item.name).toBe("Claude Export to PDF");
    expect(p.history.map((r) => r.users)).toEqual([4000, 9000, 11000, 12000]);
    expect(p.week).toEqual({ from: { day: "2026-12-12", users: 11000 }, to: { day: "2026-12-19", users: 12000 }, gain: 1000, pace: 142.9 });
    expect(p.month!.from.day).toBe("2026-11-01");
    expect(p.month!.gain).toBe(8000);
    expect(p.siblings.map((s) => s.id)).toEqual([id("b")]);
    expect(p.latest).toEqual({ day: "2026-12-19", users: 12000 });
  });
  test("the newest count is the later of the page and the readings", async () => {
    const d = seeded();
    d.run(`INSERT INTO users (id, day, users) VALUES ('${id("c")}','2026-12-15',91000);`); // a term check read it after the page read of 12-01
    expect((await itemPage(d, id("c")))!.latest).toEqual({ day: "2026-12-15", users: 91000 });
    expect((await itemPage(d, id("d")))!.latest).toBeNull();
  });
  test("gone only when the scan has not read the page since", async () => {
    expect((await itemPage(seeded(), id("a")))!.gone).toBeNull(); // listed again: read on 12-19, missing on 11-20
    expect((await itemPage(seeded(), id("c")))!.gone).toBe("2026-12-10");
  });
  test("rank in the store and the category, the publisher's totals", async () => {
    const p = (await itemPage(seeded(), id("a")))!;
    expect(p.rank).toEqual({ store: 2, storeOf: 3, cat: 1, catOf: 2 }); // Tab Sorter is bigger, in another category
    expect(p.publisher).toEqual({ items: 2, users: 12300, first: "2026-10-01" });
    expect((await itemPage(seeded(), id("d")))!.rank).toBeNull(); // no count: no place
  });
  test("without the day tables: no terms and no day it was spotted", async () => {
    const p = (await itemPage(seeded(), id("a")))!;
    expect(p.terms).toEqual([]);
    expect(p.found).toBeNull();
  });
  test("terms from the day tables: an opening first, then leading, then entering, one line a term, newest first", async () => {
    const d = seeded();
    d.run(`CREATE TABLE entrants (day TEXT, term TEXT, rank INTEGER, name TEXT, users INTEGER, age_days INTEGER);
      CREATE TABLE judged (day TEXT, term TEXT, leader TEXT);
      CREATE TABLE gaps (day TEXT, kind TEXT, term TEXT, id TEXT, name TEXT, users INTEGER, days INTEGER);
      CREATE TABLE new_items (day TEXT, id TEXT);
      INSERT INTO entrants VALUES ('2026-12-10','claude export',3,'Claude Export to PDF',1,1),('2026-12-12','claude export',2,'Claude Export to PDF',1,1),('2026-12-11','pdf',1,'Claude Export to PDF',1,1);
      INSERT INTO judged VALUES ('2026-12-18','claude export','Claude Export to PDF'),('2026-12-01','chat pdf','Claude Export to PDF');
      INSERT INTO gaps VALUES ('2026-12-19','stale','chat pdf','${id("a")}','x',1,400),('2026-12-19','delisted','-','${id("a")}','x',1,null);
      INSERT INTO new_items VALUES ('2026-10-02','${id("a")}'),('2026-10-05','${id("a")}');`);
    const p = (await itemPage(d, id("a")))!;
    expect(p.found).toBe("2026-10-02");
    expect(p.terms).toEqual([
      { term: "chat pdf", role: "opening", day: "2026-12-19", kind: "stale" },
      { term: "claude export", role: "leader", day: "2026-12-18" },
      { term: "pdf", role: "entrant", day: "2026-12-11", rank: 1 },
    ]);
  });
  test("keywords: the terms of its name, how many names carry each and how many launched lately", async () => {
    expect(nameTerms("Claude Export to PDF")).toEqual(["claude export", "export to pdf", "claude", "export"]);
    const d = seeded();
    for (const sql of upsertSql([[id("e"), "Claude Export Pro", 50, null, null, "productivity/tools", new Date().toISOString().slice(0, 10), "", "", "pub9", "", "2026-12-19"]])) d.run(sql);
    const k = (await itemPage(d, id("a")))!.keywords;
    const aRecent = "2026-10-01" >= recentSince() ? 1 : 0; // a launched on 2026-10-01, e today
    expect(k.find((x) => x.term === "claude export")).toEqual({ term: "claude export", names: 2, recent: 1 + aRecent, checked: false });
    expect(k.find((x) => x.term === "export")!.names).toBe(4); // "100% claude_export" has the word too
  });
  test("keywords as the scan counted them, by whole words; a later count leaves nothing old", async () => {
    const { countNames, nameCountsSql, recentSince } = await import("../src/namecounts");
    const d = seeded(), today = new Date().toISOString().slice(0, 10);
    let had = new Map<string, { names: number; recent: number }>();
    const count = async (name: string) => {
      for (const sql of upsertSql([[id("e"), name, 50, null, null, "productivity/tools", today, "", "", "pub9", "", today]])) d.run(sql);
      const now = countNames((await d.prepare("SELECT id, name, created FROM items").bind().all<{ id: string; name: string; created: string | null }>()).results, recentSince());
      d.run(nameCountsSql(now, had));
      had = now;
      expect((await d.prepare("SELECT term FROM name_terms WHERE term <> '' ORDER BY term").bind().all<{ term: string }>()).results.map((r) => r.term)).toEqual([...now.keys()].sort());
    };
    const names = async (c: string) => Object.fromEntries((await itemPage(d, id(c)))!.keywords.map((k) => [k.term, k.names]));
    await count("Claude Exporter Pro");
    // "claude_export" is the two words; "exporter" is another word than "export"
    expect(await names("a")).toEqual({ "claude export": 2, "export to pdf": 1, claude: 4, export: 3 });
    expect((await itemPage(d, id("e")))!.keywords.find((k) => k.term === "exporter")).toEqual({ term: "exporter", names: 1, recent: 1, checked: false });
    await count("Tab Sorter Pro");
    expect(await names("c")).toEqual({ sorter: 2 });
    expect(await names("a")).toEqual({ "claude export": 2, "export to pdf": 1, claude: 3, export: 3 });
  });
  test("similar: same category, other publishers, a word of the name in common", async () => {
    const d = seeded();
    for (const sql of upsertSql([[id("e"), "PDF Export Pro", 50, null, null, "productivity/tools", "", "", "", "pub9", "", "2026-12-19"],
      [id("f"), "PDF Export Elsewhere", 70, null, null, "lifestyle/fun", "", "", "", "pub9", "", "2026-12-19"]])) d.run(sql);
    expect((await itemPage(d, id("a")))!.similar.map((x) => x.id)).toEqual([id("e")]); // b is the same publisher, f another category
  });
  test("not read: null; not an id: refused", async () => {
    expect(await itemPage(seeded(), id("p"))).toBeNull();
    expect(itemPage(seeded(), "nope")).rejects.toBeInstanceOf(ItemError);
  });
});

describe("change", () => {
  const h = (...r: [string, number][]) => r.map(([day, users]) => ({ day, users }));
  test("one reading gives none", () => expect(change(h(["2026-12-19", 5]), 7)).toBeNull());
  test("readings closer than half the span give none", () => expect(change(h(["2026-12-17", 5], ["2026-12-19", 9]), 7)).toBeNull());
  test("the first reading stands in when none is old enough", () => {
    expect(change(h(["2026-12-14", 10], ["2026-12-19", 5]), 7)).toMatchObject({ gain: -5, pace: -1 });
  });
});

test("the chart has a dot and a hover value per reading", () => {
  const svg = usersChart([{ day: "2026-12-01", users: 100 }, { day: "2026-12-08", users: 250 }, { day: "2026-12-19", users: 240 }], (n) => String(n));
  expect(svg.match(/class="pt1"/g)!.length).toBe(3);
  expect(svg).toContain('data-v="250 users" data-l="2026-12-08"');
  expect(svg).toContain(">2026-12-01<");
});

test("the new pages have Chinese wording", () => {
  expect(zh("users on 2026-12-19")).toBe("2026-12-19 的用户数");
  expect(zh("in a week (2026-12-12 to 2026-12-19)")).toBe("一周内（2026-12-12 至 2026-12-19）");
  expect(zh("One reading so far: 14 users on 2026-12-19. The scan reads this extension about every 7 days and keeps a count when it changed."))
    .toBe("目前只有一次读数：2026-12-19 有 14 用户。扫描大约每 7 天读一次这个插件，数字有变化时才留一条。");
});

describe("icons", () => {
  const url = "https://lh3.googleusercontent.com/abc-DEF_1";
  test("only the address is kept; a newer reading replaces it, a row without one keeps it", async () => {
    const d = db();
    for (const sql of upsertSql([[id("a"), "A", 1, "", "", "", "", "", "", "", "", "2026-12-19", url], [id("b"), "B", 1, "", "", "", "", "", "", "", "", "2026-12-19", "https://evil.example/x.png"]])) d.run(sql);
    expect(await iconUrl(d, id("a"), 64)).toBe(`${url}=s64`);
    expect(await iconUrl(d, id("a"), 999)).toBe(`${url}=s64`);
    expect(await iconUrl(d, id("b"), 64)).toBeNull();
    for (const sql of upsertSql([[id("a"), "A", 2, "", "", "", "", "", "", "", "", "2026-12-20"]])) d.run(sql);
    expect(await iconUrl(d, id("a"), 32)).toBe(`${url}=s32`);
    for (const sql of upsertSql([[id("a"), "A", 2, "", "", "", "", "", "", "", "", "2026-12-01", url + "old"]])) d.run(sql);
    expect(await iconUrl(d, id("a"), 128)).toBe(`${url}=s128`);
    expect(await iconUrl(d, "nope", 64)).toBeNull();
  });
});
