// The search by name: which files can hold a word, the lines in them, and that it finds what D1 finds by walking every row, asking it only by id.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { ITEMS_SCHEMA } from "../src/backfill";
import { NAMING } from "../src/config";
import { SEARCH_MAX, searchItems, type Db } from "../src/items";
import { fullNames } from "../src/naming";
import { filesWith, gramsOf, idsIn, type NameFiles } from "../src/search";

const A = "abcdefghijklmnop", id = (n: number) => [...n.toString(16).padStart(32, "0")].map((c) => A[parseInt(c, 16)]).join("");
const PARTS = ["Tab", "Manager", "PDF", "Export", "Claude", "翻译", "网页", "Grün", "x2", "claude_export", "100%", "Sorter", "Dark", "Mode"];
const LEFT = 40;
const list = Array.from({ length: 900 }, (_, i) => ({ id: id(i), users: i % 9 ? (i * 7919) % 100_003 : null, name: [PARTS[i % PARTS.length], PARTS[(i * 5 + 3) % PARTS.length], PARTS[(i * 11 + 1) % PARTS.length], i === 700 ? "Quokka" : `n${i}`].join(" ") }));

function setup() {
  const d = new Database(":memory:"), asked: string[] = [], read: number[] = [];
  d.exec(ITEMS_SCHEMA);
  const add = d.query("INSERT INTO items (id, name, users) VALUES (?, ?, ?)");
  for (const x of list) add.run(x.id, x.name, x.users);
  const db: Db = { prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => { asked.push(sql); return { results: d.query(sql).all(...(v as string[])) as T[] }; } }) }) };
  const texts = [...fullNames(list.slice(LEFT), 12), ...fullNames(list.slice(0, LEFT), 1)];
  const files: NameFiles = { full: texts.length, grams: gramsOf(texts), text: async (k) => { read.push(k); return texts[k] ?? null; } };
  return { db, files, texts, asked, read };
}

describe("a search in the files", () => {
  test("finds what walking every row finds, in the same order", async () => {
    const { db, files } = setup();
    for (const q of ["tab", "TAB manager", "翻译", "网页 翻译", "n70", "quokka", "claude_export", "100%", "x2 dark", "ana", "grün", "n1 tab", "nothing"]) {
      const slow = await searchItems(db, q), fast = await searchItems(db, q, async () => files);
      expect([q, fast.map((x) => x.users)]).toEqual([q, slow.map((x) => x.users)]);
      if (slow.length < SEARCH_MAX) expect(fast.map((x) => x.id).sort()).toEqual(slow.map((x) => x.id).sort());
    }
  });
  test("a word nobody uses opens no file and asks D1 nothing; one with an answer asks by id", async () => {
    const { db, files, asked, read } = setup();
    expect(await searchItems(db, "zzyzxq", async () => files)).toEqual([]);
    expect([asked, read]).toEqual([[], []]);
    expect(await searchItems(db, "quokka", async () => files)).toHaveLength(1);
    expect([asked.length, asked[0]!.includes("instr"), read.length]).toEqual([1, false, 1]);
  });
  test("a file that cannot be read, or none at all: D1 looks as before", async () => {
    const { db, files, asked } = setup();
    for (const names of [async () => ({ ...files, text: async () => null }), async () => null]) expect(await searchItems(db, "quokka", names)).toHaveLength(1);
    expect(asked.every((q) => q.includes("instr"))).toBe(true);
  });
});

test("the bits never miss a file, and the letters of an id are no name", () => {
  const { texts, files } = setup();
  for (const w of ["tab", "ab", "翻译", "quokka", "x2", "n899"]) {
    const really = texts.flatMap((t, k) => (idsIn(t, [w], 1).length ? [k] : []));
    expect([w, really.filter((k) => !filesWith(files.grams, [w]).includes(k))]).toEqual([w, []]);
  }
  expect(idsIn(`${"abcd".repeat(8)}\t5\tCalm\n${"bcda".repeat(8)}\t4\tMy ABCD`, ["abcd"], 9)).toEqual(["bcda".repeat(8)]);
  // the files of the build and what left the store have a bit each
  expect(NAMING.shards + 1).toBeLessThanOrEqual(64);
});
