// An extension taken out on request is dropped wherever the store is read, and its rows leave D1.
import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { REMOVED } from "../src/config";
import { ITEMS_SCHEMA } from "../src/backfill";
import { parseItems, shardEntries } from "../src/cws";
import { removedSql, SCHEMA } from "../scripts/d1";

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
