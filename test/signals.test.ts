// Warning signs on big extensions: the same SQL the Worker runs on D1, here on an in-memory SQLite.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ITEMS_SCHEMA, upsertSql } from "../src/backfill";
import type { Db } from "../src/items";
import { added, ratingFall, signals } from "../src/signals";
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

test("each kind of sign on extensions with 10,000+ users", async () => {
  const d = db();
  for (const sql of upsertSql([
    [id("a"), "Shrinking Saver", 40000, 3.1, 400, "productivity/tools", "2020-01-01", "2026-11-01", null, "p1", "", "2026-12-21"],
    [id("b"), "Old Giant", 900000, 4.0, 9000, "productivity/tools", "2015-01-01", "2024-06-01", null, "p2", "", "2026-12-21"],
    [id("c"), "Small Thing", 500, 4.0, 3, "productivity/tools", "2020-01-01", "2023-01-01", null, "p3", "", "2026-12-21"],
    [id("d"), "Gone Giant", 80000, 4.0, 90, "productivity/tools", "2015-01-01", "2023-01-01", null, "p4", "", "2026-12-01"],
  ] as never)) d.run(sql);
  d.run(`DELETE FROM users;
    INSERT INTO users (id, day, users) VALUES ('${id("a")}','2026-11-20',60000),('${id("a")}','2026-12-01',50000),('${id("a")}','2026-12-20',40000),
      ('${id("b")}','2026-11-20',900000),('${id("b")}','2026-12-20',900000);
    INSERT INTO items_gone (id, day) VALUES ('${id("d")}','2026-12-10');
    INSERT INTO changes (id, day, kind, before, after) VALUES
      ('${id("a")}','2026-12-20','perms','["storage"]','["storage","cookies","history"]'),
      ('${id("b")}','2026-12-20','perms','["storage","tabs"]','["storage"]'),
      ('${id("b")}','2026-12-20','hosts','[]','["<all_urls>"]'),
      ('${id("a")}','2026-12-19','publisher','Ann','Growth Media Ltd');
    INSERT INTO ratings (id, day, rating, ratings) VALUES ('${id("a")}','2026-12-01',4.2,380),('${id("a")}','2026-12-20',3.1,400);
    INSERT INTO details (id, mv, read) VALUES ('${id("b")}', 2, '2026-12-21'), ('${id("a")}', 3, '2026-12-21');`);
  const s = await signals(d, "2026-12-21");
  // compared with the last reading at least 14 days before the latest one: 50,000 on 12-01, not 60,000
  expect(s.drop.map((r) => [r.name, r.before, r.after])).toEqual([["Shrinking Saver", 50000, 40000]]);
  // only what was added, and a change that only took a permission away is left out
  expect(s.perms.map((r) => [r.name, r.before, r.after]).sort()).toEqual([["Old Giant", "sites", "<all_urls>"], ["Shrinking Saver", "permissions", "cookies, history"]]);
  expect(s.owner.map((r) => [r.name, r.before, r.after])).toEqual([["Shrinking Saver", "Ann", "Growth Media Ltd"]]);
  expect(s.rating.map((r) => [r.name, r.before, r.after])).toEqual([["Shrinking Saver", 4.2, 3.1]]);
  // the small one and the one that left the store are not listed
  expect(s.stale.map((r) => [r.name, r.day])).toEqual([["Old Giant", "2024-06-01"]]);
  expect(s.mv2.map((r) => r.name)).toEqual(["Old Giant"]);
});

test("the page of one extension goes by the same rule as the list, for any number of users", () => {
  const r = (day: string, rating: number, ratings = 60) => ({ day, rating, ratings });
  expect(ratingFall([r("2026-11-01", 4.8), r("2026-12-01", 4.2, 380), r("2026-12-20", 3.1, 400)], "2026-12-21")).toEqual({ from: { day: "2026-12-01", rating: 4.2 }, to: { day: "2026-12-20", rating: 3.1 } });
  expect(ratingFall([r("2026-12-01", 4.2), r("2026-12-20", 4.1)], "2026-12-21")).toBeNull(); // too little
  expect(ratingFall([r("2026-12-10", 4.2), r("2026-12-20", 3.1)], "2026-12-21")).toBeNull(); // too close together
  expect(ratingFall([r("2026-12-01", 4.2), r("2026-12-20", 3.1, 9)], "2026-12-21")).toBeNull(); // few ratings
  expect(ratingFall([r("2026-09-01", 4.2), r("2026-10-20", 3.1)], "2026-12-21")).toBeNull(); // long ago
  expect(ratingFall([], "2026-12-21")).toBeNull();
});

test("added permissions, from the JSON the details table keeps", () => {
  expect(added('["a","b"]', '["b","c"]')).toEqual(["c"]);
  expect(added(null, "oops")).toEqual([]);
});

test("the new lines read in Chinese", () => {
  expect(zh("Warning signs")).toBe("风险信号");
  expect(zh("From 4.7 to 4.4 between 2026-11-20 and 2026-12-22")).toBe("2026-11-20 到 2026-12-22，从 4.7 降到 4.4");
  expect(zh("fell by")).toBe("降了");
  expect(zh("Losing users")).toBe("用户在掉");
});
