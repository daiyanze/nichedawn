// The backfill's file and SQL shapes; no network.
import { describe, expect, test } from "bun:test";
import { itemsSql, parseReads, shardFiles, type Read } from "../src/backfill";
import { parseCsv } from "../src/csv";

const id = (c: string) => c.repeat(32);
const read = (c: string, name: string, users: number | null, day: string): Read =>
  ({ id: id(c), name, users, rating: 4.5, nr: 10, cat: "productivity/tools", site: null, created: 1_700_000_000, updated: 1_750_000_000, pub: { id: "u1", name: "P" }, desc: "Does a thing", read: day });

describe("backfill", () => {
  test("items.jsonl: the last line of an id wins and a cut line is skipped", () => {
    const text = [JSON.stringify(read("a", "Old", 1, "2026-12-19")), JSON.stringify(read("a", "New", 2, "2026-12-20")), '{"id":"' + id("b")].join("\n");
    const m = parseReads(text);
    expect(m.size).toBe(1);
    expect(m.get(id("a"))!.name).toBe("New");
  });
  test("one CSV per first letter; a newer reading replaces an older row, an older one does not", () => {
    const first = shardFiles([read("a", "It's, a name", 5, "2026-12-19"), read("b", "B", null, "2026-12-19")]);
    expect(Object.keys(first)).toEqual(["backfill/items-a.csv", "backfill/items-b.csv"]);
    const rows = parseCsv(first["backfill/items-a.csv"]);
    expect(rows[1]).toEqual([id("a"), "It's, a name", "5", "4.5", "10", "productivity/tools", "2023-11-14", "2025-06-15", "", "u1", "Does a thing", "2026-12-19", ""]);
    const again = shardFiles([read("a", "Renamed", 9, "2026-12-25")], first);
    expect(parseCsv(again["backfill/items-a.csv"])[1][1]).toBe("Renamed");
    expect(again["backfill/items-b.csv"]).toBe(first["backfill/items-b.csv"]);
    const stale = shardFiles([read("a", "Stale", 1, "2026-12-01")], again);
    expect(parseCsv(stale["backfill/items-a.csv"])[1][1]).toBe("Renamed");
  });
  test("files from before the icon column are read, padded, and keep their rows", () => {
    const old = { "backfill/items-a.csv": `${["id", "name", "users", "rating", "ratings", "category", "created", "updated", "site", "publisher", "summary", "read"].join(",")}\n${id("a")},Old,5,,,,,,,,,2026-12-19\n` };
    const icon = "https://lh3.googleusercontent.com/abc-DEF_1";
    const files = shardFiles([{ ...read("b", "B", 1, "2026-12-20"), id: id("a").slice(0, 31) + "b", icon }], old);
    const rows = parseCsv(files["backfill/items-a.csv"]);
    expect(rows[0].at(-1)).toBe("icon");
    expect(rows.slice(1).map((r) => [r[1], r.length, r[12]])).toEqual([["Old", 13, ""], ["B", 13, icon]]);
  });
  test("SQL: split in parts, quotes escaped, no users row without a count", () => {
    const parts = itemsSql([read("a", "It's", 5, "2026-12-19"), read("b", "B", null, "2026-12-19"), read("c", "C", 0, "2026-12-19")], 2);
    expect(parts.length).toBe(2);
    expect(parts[0]).toContain("'It''s'");
    expect(parts[0]).toContain(`INSERT OR IGNORE INTO users (id, day, users) VALUES\n('${id("a")}','2026-12-19',5);`);
    expect(parts[0]).not.toContain(`('${id("b")}','2026-12-19'`);
    expect(parts[1]).toContain(`('${id("c")}','2026-12-19',0)`);
  });
});
