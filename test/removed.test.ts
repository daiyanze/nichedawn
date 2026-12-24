// An extension taken out on request is dropped wherever the store is read, and its rows leave D1.
import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { REMOVED } from "../src/config";
import { ITEMS_SCHEMA } from "../src/backfill";
import { parseItems, shardEntries } from "../src/cws";
import { csv, parseCsv } from "../src/csv";
import { scrub, type Removed } from "../src/removed";
import { daySql, removedSql, SCHEMA } from "../scripts/d1";
import { scrubAll, takeRemoved } from "../scripts/removed";
import { DirStore } from "../src/store";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const A = "a".repeat(32), B = "b".repeat(32);
const loc = (id: string) => `<loc>https://chromewebstore.google.com/detail/some-name/${id}</loc>`;
afterEach(() => { REMOVED.length = 0; });

describe("removal on request", () => {
  test("nothing is listed by default", () => expect(REMOVED).toEqual([]));
  test("a listed id is not read from the sitemap", () => {
    expect(shardEntries(loc(A) + loc(B)).map((e) => e[0])).toEqual([A, B]);
    REMOVED.push(A);
    expect(shardEntries(loc(A) + loc(B)).map((e) => e[0])).toEqual([B]);
  });
  test("a listed id is not read from a page", () => {
    REMOVED.push(A);
    expect(parseItems("<html></html>").has(A)).toBe(false);
  });
  test("its rows are deleted from every table that names an extension", () => {
    const db = new Database(":memory:");
    db.exec(SCHEMA);
    db.exec(ITEMS_SCHEMA);
    for (const id of [A, B]) {
      db.exec(`INSERT INTO users (id, day, users) VALUES ('${id}', '2026-12-20', 5); INSERT INTO new_items (day, id, name) VALUES ('2026-12-20', '${id}', 'x');
        INSERT INTO items (id, name) VALUES ('${id}', 'x'); INSERT INTO items_gone (id, day) VALUES ('${id}', '2026-12-20');`);
    }
    expect(removedSql([])).toEqual([]);
    expect(removedSql(["not an id'; DROP TABLE users; --"])).toEqual([]);
    db.exec(removedSql([A]).join("\n"));
    for (const t of ["users", "new_items", "items", "items_gone"]) expect(db.query(`SELECT id FROM ${t}`).all()).toEqual([{ id: B }]);
  });
});

describe("the files the scan wrote", () => {
  const LONG = `Tab "Saver", ${"x".repeat(80)}`, list: Removed[] = [{ id: A, name: LONG }];
  const clean = (file: string, text: string) => scrub(file, text, list, { parse: parseCsv, write: csv });
  test("JSON: records by id, records without one by name, ids in lists, and the leader", () => {
    const day = { gaps: [{ id: A, name: "x" }, { id: B, name: LONG }], entrants: { tabs: [{ name: LONG.slice(0, 80), users: 3 }, { name: "Other", users: 1 }] }, verdicts: [{ term: "tabs", leader: `${LONG.slice(0, 50)} (1290, 6d)` }], fresh: [A, B], items: { [A]: { n: 1 }, [B]: { n: 2 } }, n: 0 };
    expect(JSON.parse(clean("day.json", JSON.stringify(day))!)).toEqual({ gaps: [{ id: B, name: LONG }], entrants: { tabs: [{ name: "Other", users: 1 }] }, verdicts: [{ term: "tabs", leader: "" }], fresh: [B], items: { [B]: { n: 2 } }, n: 0 });
  });
  test("CSV: its row, its place as a leader and as an example", () => {
    expect(parseCsv(clean("new.csv", csv([["id", "name"], [A, LONG], [B, "Other"]]))!)).toEqual([["id", "name"], [B, "Other"]]);
    expect(parseCsv(clean("report.csv", csv([["term", "top_new_examples"], ["tabs", `${LONG.slice(0, 50)} (3, 6d) | Other (1, 2d)`]]))!)[1]).toEqual(["tabs", "Other (1, 2d)"]);
    expect(parseCsv(clean("judged.csv", csv([["term", "leader"], ["tabs", `${LONG.slice(0, 50)} (1290, 6d)`]]))!)[1]).toEqual(["tabs", ""]);
  });
  test("lines, and a file that says nothing about it is left as it is", () => {
    expect(clean("snap/2026-12-20.txt", `${A}\ttab-saver\n${B}\tother\n`)).toBe(`${B}\tother\n`);
    expect(clean("day.json", '{ "a": 1 }')).toBeNull();
  });
  test("a folder: only what names it is written again, and the scan then leaves it out", async () => {
    const dir = await mkdtemp(join(tmpdir(), "removed-"));
    try {
      const st = new DirStore(dir);
      await st.putText("catalog/items.json", JSON.stringify({ [A]: {}, [B]: {} }));
      await st.putText("snap/LATEST", "2026-12-20");
      await st.putText("removed.json", JSON.stringify(list));
      expect(await scrubAll(st, list)).toEqual(["catalog/items.json"]);
      expect(await scrubAll(st, list)).toEqual([]);
      await takeRemoved(dir);
      await takeRemoved(dir);
      expect(REMOVED).toEqual([A]);
    } finally { await rm(dir, { recursive: true }); }
  });
  test("a day read into D1 after somebody asked does not bring it back", async () => {
    const dir = await mkdtemp(join(tmpdir(), "removed-"));
    try {
      const st = new DirStore(dir), db = new Database(":memory:");
      await st.putText("runs/2026-12-21/day.json", JSON.stringify({ day: "2026-12-21", meta: {}, cats: {}, entrants: { tabs: [{ name: LONG.slice(0, 80), users: 3, age: 1 }, { name: "Other", users: 1, age: 1 }] } }));
      await st.putText("runs/2026-12-21/new.csv", csv([["id", "name", "users", "rating", "ratings", "category", "created", "site"], [A, LONG, 3, "", "", "x", "2026-12-20", ""], [B, "Other", 1, "", "", "x", "2026-12-20", ""]]));
      db.exec(SCHEMA + ITEMS_SCHEMA + "CREATE TABLE IF NOT EXISTS removed (id TEXT PRIMARY KEY, name TEXT, at INTEGER, kept TEXT);");
      db.query("INSERT INTO removed (id, name) VALUES (?, ?)").run(A, LONG);
      db.exec(`INSERT INTO judged (day, term, leader) VALUES ('2026-12-20', 'tabs', '${LONG.slice(0, 50)} (1290, 6d)'), ('2026-12-20', 'other', 'Other (1, 2d)')`);
      db.exec(await daySql(dir, "2026-12-21"));
      for (const t of ["items", "new_items"]) expect(db.query(`SELECT id FROM ${t}`).all()).toEqual([{ id: B }]);
      expect(db.query("SELECT name FROM entrants").all()).toEqual([{ name: "Other" }]);
      expect(db.query("SELECT leader FROM judged ORDER BY term").all()).toEqual([{ leader: "Other (1, 2d)" }, { leader: "" }]);
    } finally { await rm(dir, { recursive: true }); }
  });
  test("a day read into D1 notices a new name before the re-read replaces the old one", async () => {
    const dir = await mkdtemp(join(tmpdir(), "renamed-"));
    try {
      const st = new DirStore(dir), db = new Database(":memory:");
      await st.putText("runs/2026-12-21/day.json", JSON.stringify({ day: "2026-12-21", meta: {}, cats: {}, entrants: {} }));
      await st.putText("runs/2026-12-21/refresh.csv", csv([["id", "name", "users", "rating", "ratings", "category", "created", "updated", "site", "publisher", "summary", "read"], [B, "New", 9, "", "", "x", "2026-12-01", "", "", "", "Same", "2026-12-21"]]));
      await st.putText("runs/2026-12-21/details.jsonl", JSON.stringify({ id: B, name: "New", summary: "Same" }));
      db.exec(SCHEMA + ITEMS_SCHEMA + `INSERT INTO items (id, name, summary, read) VALUES ('${B}', 'Old', 'Same', '2026-12-10');`);
      db.exec(await daySql(dir, "2026-12-21"));
      expect(db.query("SELECT kind, before, after FROM changes").all()).toEqual([{ kind: "name", before: "Old", after: "New" }]);
      expect(db.query("SELECT name, users, read FROM items").all()).toEqual([{ name: "New", users: 9, read: "2026-12-21" }]);
    } finally { await rm(dir, { recursive: true }); }
  });
});
