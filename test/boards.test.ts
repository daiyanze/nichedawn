// The store's three boards: the same SQL the Worker runs on D1, here on an in-memory SQLite.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ITEMS_SCHEMA, upsertSql } from "../src/backfill";
import { allBoard, board, boardQuery, goneBoard, newBoard, risingBoard, RISING_SQL, shift, type BoardQuery, type GoneRow, type RisingRow } from "../src/boards";
import { ItemError, type Db } from "../src/items";
import { SCHEMA } from "../scripts/d1";
import { zh } from "../web/shell/zh";

const id = (c: string) => c.repeat(32);

function seeded(): Db & { exec(sql: string): void } {
  const d = new Database(":memory:");
  d.exec(SCHEMA);
  d.exec(ITEMS_SCHEMA);
  for (const day of ["2026-12-01", "2026-12-12", "2026-12-18", "2026-12-19"]) d.exec(`INSERT INTO days (day) VALUES ('${day}')`);
  for (const sql of upsertSql([
    [id("a"), "Big Old One", 50000, 4.5, 900, "productivity/tools", "2021-01-01", "2026-11-01", "", "", "", "2026-12-12"],
    [id("b"), "Fresh Riser", 900, "", "", "productivity/tools", "2026-12-10", "", "", "", "", "2026-12-19"],
    [id("c"), "Left And Back", 7000, "", "", "", "2024-01-01", "", "", "", "", "2026-12-19"],
    [id("d"), "Really Gone", 12000, "", "", "lifestyle/fun", "2023-05-05", "2026-01-01", "", "", "", "2026-12-10"],
    [id("e"), "Small Gone", 40, "", "", "", "2026-11-11", "", "", "", "", "2026-12-17"],
  ])) d.exec(sql);
  d.exec(`INSERT INTO new_items (day, id, name, users, category, created) VALUES
    ('2026-12-19','${id("b")}','Fresh Riser',3,'productivity/tools','2026-12-10'),
    ('2026-12-19','${id("f")}','Just Listed',NULL,'productivity/tools','2026-12-18'),
    ('2026-12-18','${id("g")}','Yesterday',20,'lifestyle/fun','2025-02-02'),
    ('2026-12-01','${id("h")}','Weeks Ago',5000,'lifestyle/fun','2026-11-30');
  INSERT INTO items_gone (id, day) VALUES ('${id("c")}','2026-12-15'),('${id("d")}','2026-12-18'),('${id("e")}','2026-12-19'),('${id("p")}','2026-12-19');
  INSERT INTO users (id, day, users) VALUES
    ('${id("a")}','2026-11-12',49000),('${id("a")}','2026-12-12',50000),
    ('${id("b")}','2026-12-12',300),('${id("b")}','2026-12-19',900),
    ('${id("c")}','2026-10-01',2000),('${id("c")}','2026-12-19',7000),
    ('${id("d")}','2026-12-10',12000),
    ('${id("e")}','2026-12-12',50),('${id("e")}','2026-12-17',40);`);
  return { exec: (sql) => { d.exec(sql); }, prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) };
}

test("a day moved by a number of days", () => {
  expect(shift("2026-12-19", -6)).toBe("2026-12-13");
  expect(shift("2026-12-31", 1)).toBe("2027-01-01");
});

test("new: the window counts back from the latest scan; the newest known count sorts them, no count last", async () => {
  const day = await newBoard(seeded(), 1);
  expect(day.from).toBe("2026-12-19");
  expect(day.rows.map((r) => [r.name, r.users])).toEqual([["Fresh Riser", 900], ["Just Listed", null]]);
  // every count comes with the day it was read
  for (const r of day.rows) expect(r.read).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const week = await newBoard(seeded(), 7);
  expect(week.total).toBe(3);
  expect(week.rows.map((r) => r.name)).toEqual(["Fresh Riser", "Yesterday", "Just Listed"]);
  expect((await newBoard(seeded(), 30)).rows[0].name).toBe("Weeks Ago");
});

test("new over 90 days goes by the launch date and leaves out ones that left the store", async () => {
  const b = await newBoard(seeded(), 90);
  expect(b.from).toBe("2026-09-21");
  // Small Gone launched in the window but left the store; Big Old One launched years ago
  expect(b.rows.map((r) => [r.name, r.day, r.users])).toEqual([["Fresh Riser", "2026-12-10", 900]]);
  expect((await newBoard(seeded(), 90, { filter: { users: "1000.." } })).rows).toEqual([]);
  expect((await board(seeded(), "new", "90", "")).kind).toBe("new");
});

test("gone: biggest first; one read again since is listed again; one never read is counted but has no row", async () => {
  const b = await goneBoard(seeded(), 7);
  expect(b.total).toBe(4);
  expect(b.rows.map((r) => r.name)).toEqual(["Really Gone", "Small Gone"]);
  expect((b.rows[0] as GoneRow).day).toBe("2026-12-18");
  expect((b.rows[0] as GoneRow).read <= (b.rows[0] as GoneRow).day).toBe(true);
});

test("rising: the two latest readings, when the latest is recent, higher, and the gap is short", async () => {
  const b = await risingBoard(seeded(), "gain");
  // a: latest reading 12-12 is in the 8 days; b: +600 in 7 days; c: readings 79 days apart; e: fell
  expect(b.rows.map((r) => [r.name, r.gain, r.pace])).toEqual([["Big Old One", 1000, 33.3], ["Fresh Riser", 600, 85.7]]);
  const rate = await risingBoard(seeded(), "rate");
  expect(rate.rows.map((r: RisingRow) => r.name)).toEqual(["Fresh Riser", "Big Old One"]);
});

test("what a request may ask for", async () => {
  expect((await board(seeded(), "new", "", "")).from).toBe("2026-12-13");
  expect((await board(seeded(), "rising", "", "rate")).kind).toBe("rising");
  expect(() => board(seeded(), "new", "5", "")).toThrow(ItemError);
  expect(() => board(seeded(), "top", "7", "")).toThrow(ItemError);
});

test("a board pages, sorts by any column and filters by each", async () => {
  const names = (b: { rows: { name: string }[] }) => b.rows.map((r) => r.name);
  // by name, a page of two
  const p0 = await newBoard(seeded(), 30, { order: "name", dir: "asc", size: 2 });
  expect([p0.matched, p0.all, names(p0)]).toEqual([4, 4, ["Fresh Riser", "Just Listed"]]);
  expect(names(await newBoard(seeded(), 30, { order: "name", dir: "asc", size: 2, page: 1 }))).toEqual(["Weeks Ago", "Yesterday"]);
  // a page past the end is the last page
  expect((await newBoard(seeded(), 30, { size: 2, page: 9 })).page).toBe(1);
  // a row with no users goes last both ways
  expect(names(await newBoard(seeded(), 30, { order: "users", dir: "asc" })).at(-1)).toBe("Just Listed");
  // words, a range of users, a day given in part, one category
  expect(names(await newBoard(seeded(), 30, { filter: { name: "LIST" } }))).toEqual(["Just Listed"]);
  expect(names(await newBoard(seeded(), 30, { filter: { users: "20..1000" } }))).toEqual(["Fresh Riser", "Yesterday"]);
  expect(names(await newBoard(seeded(), 30, { filter: { created: "2026-11..2026-12" } }))).toEqual(["Weeks Ago", "Fresh Riser", "Just Listed"]);
  expect(names(await newBoard(seeded(), 30, { filter: { created: "..2025" } }))).toEqual(["Yesterday"]);
  const cat = await newBoard(seeded(), 30, { filter: { category: "lifestyle/fun" } });
  expect([cat.matched, cat.total, names(cat)]).toEqual([2, 4, ["Weeks Ago", "Yesterday"]]);
  expect(cat.facets.category).toEqual([["productivity/tools", 2], ["lifestyle/fun", 2]].sort((a, b) => (a[0] < b[0] ? -1 : 1)) as [string, number][]);
  // a column or a filter the board does not have is left out; so is a range that is not one
  const odd = await newBoard(seeded(), 30, { order: "id; DROP TABLE items", filter: { "id; --": "x", users: "lots..", created: "soon" } });
  expect([odd.order, odd.matched]).toEqual(["users", 4]);
  // gone and rising take the same
  expect(names(await goneBoard(seeded(), 7, { order: "users", dir: "asc" }))).toEqual(["Small Gone", "Really Gone"]);
  const rising = await risingBoard(seeded(), "gain", { order: "pace" });
  expect(rising.rows.map((r: RisingRow) => [r.name, r.growth])).toEqual([["Fresh Riser", 200], ["Big Old One", 2]]);
});

test("the address of a board query", () => {
  expect(boardQuery(new URLSearchParams("order=users&dir=asc&page=2&size=50&f.name=pdf&f.users=100..&f.created="))).toEqual({ order: "users", dir: "asc", page: 2, filter: { name: "pdf", users: "100.." } });
  expect(boardQuery(new URLSearchParams("dir=up"))).toEqual({ order: undefined, dir: undefined, page: 0, filter: {} });
});

test("the page has Chinese wording", () => {
  expect(zh("Store activity")).toBe("全店动态");
  expect(zh("top 100 of 1,202")).toBe("前 100 个，共 1,202 个");
  expect(zh("12 of 1,202 match")).toBe("1,202 个中有 12 个符合");
  expect(zh("Filter extension")).toBe("筛选插件");
  expect(zh("users, min")).toBe("用户，最小");
  expect(zh("launched, to")).toBe("上线，到");
});

test("running a day again keeps the readings other jobs wrote for that day", async () => {
  const { usersSql } = await import("../scripts/d1");
  const d = new Database(":memory:");
  d.exec(SCHEMA);
  d.exec(`INSERT INTO users (id, day, users) VALUES ('${id("a")}','2026-12-19',77)`); // the backfill read it that day
  for (let run = 0; run < 2; run++) d.exec(usersSql("2026-12-19", new Map([[id("b"), 5]])).join("\n"));
  expect(d.query("SELECT id, users FROM users ORDER BY id").all()).toEqual([{ id: id("a"), users: 77 }, { id: id("b"), users: 5 }]);
});

test("a database the scan has not given the store-wide tables yet: the query fails, the tables are made, it answers", async () => {
  const { ensureTables, missingTable } = await import("../src/items");
  const d = new Database(":memory:");
  d.exec(SCHEMA); // what the daily import made before the store-wide tables existed
  d.exec("DROP TABLE users");
  d.exec("INSERT INTO days (day) VALUES ('2026-12-19')");
  d.exec(`INSERT INTO new_items (day, id, name, users) VALUES ('2026-12-19','${id("a")}','Only In New',7)`);
  const db: Db = { prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) };
  const err = await newBoard(db, 7).catch((e) => e);
  expect(missingTable(err)).toBe(true);
  await ensureTables(db);
  expect((await newBoard(db, 7)).rows.map((r) => r.name)).toEqual(["Only In New"]);
  expect((await goneBoard(db, 7)).rows).toEqual([]);
  expect((await risingBoard(db, "gain")).rows).toEqual([]);
});

test("all: every extension read, biggest first, with the day it went missing; filters and orders like the other boards", async () => {
  const b = await allBoard(seeded());
  expect(b.total).toBe(5);
  expect(b.rows.map((r) => r.name)).toEqual(["Big Old One", "Really Gone", "Left And Back", "Fresh Riser", "Small Gone"]);
  // c was read again after it went missing, so it is listed; d and e are not
  expect(b.rows.map((r) => r.gone)).toEqual([null, "2026-12-18", null, null, "2026-12-19"]);
  expect(b.facets.category[0]).toEqual(["productivity/tools", 2]);
  const big = await allBoard(seeded(), { filter: { users: "1000..", created: "..2023" } });
  expect(big.rows.map((r) => r.name)).toEqual(["Big Old One", "Really Gone"]);
  expect(big.matched).toBe(2);
  expect((await allBoard(seeded(), { filter: { gone: "2026" } })).rows.map((r) => r.name)).toEqual(["Really Gone", "Small Gone"]);
  expect((await allBoard(seeded(), { filter: { name: "gone", category: "lifestyle/fun" } })).rows.map((r) => r.name)).toEqual(["Really Gone"]);
  // no value goes last either way
  const byRating = await allBoard(seeded(), { order: "rating", dir: "asc" });
  expect(byRating.rows[0].name).toBe("Big Old One");
  expect((await allBoard(seeded(), { order: "created", dir: "asc", size: 2 })).rows.map((r) => r.name)).toEqual(["Big Old One", "Really Gone"]);
  expect((await board(seeded(), "all", "", "")).kind).toBe("all");
});

test("rising as the scan works it out: the same rows, orders, filters and counts, also after a later day", async () => {
  const { TALLY_SQL } = await import("../src/backfill");
  const plain = seeded(), kept = seeded(), work = () => kept.exec(TALLY_SQL + RISING_SQL);
  const asks: [Parameters<typeof risingBoard>[1], BoardQuery][] = [["gain", {}], ["rate", {}], ["gain", { page: 1, size: 1 }], ["gain", { order: "name", dir: "asc" }], ["rate", { filter: { users: "600.." } }], ["gain", { filter: { name: "riser" } }], ["gain", { order: "pace", filter: { gain: "..700" } }]];
  const all = (d: ReturnType<typeof seeded>) => Promise.all(asks.map(([s, q]) => risingBoard(d, s, q)));
  work();
  expect((await all(kept))[0]!.rows).toHaveLength(2);
  expect(await all(kept)).toEqual(await all(plain));
  // b falls, a rises again, e rises for the first time
  for (const d of [plain, kept]) d.exec(`INSERT INTO days (day) VALUES ('2026-12-20'); INSERT INTO users (id, day, users) VALUES ('${id("b")}','2026-12-20',800),('${id("a")}','2026-12-20',50900),('${id("e")}','2026-12-20',45)`);
  work();
  expect((await all(kept))[0]!.rows.map((r) => r.gain)).toEqual([900, 5]);
  expect(await all(kept)).toEqual(await all(plain));
  // and days later nobody has a new reading
  for (const d of [plain, kept]) d.exec("INSERT INTO days (day) VALUES ('2026-12-31')");
  work();
  expect(await all(kept)).toEqual(await all(plain));
});

test("with the store counted by the scan, the same answers for fewer rows read", async () => {
  const { TALLY_SQL } = await import("../src/backfill");
  const { itemPage } = await import("../src/items");
  const asks: BoardQuery[] = [{}, { page: 1, size: 2 }, { filter: { users: "1000.." } }, { filter: { gone: "2026" } }, { filter: { iap: "unknown" } }, { filter: { category: "lifestyle/fun" } }, { filter: { name: "nothing has this" } }, { order: "rating", dir: "asc" }, { order: "gone" }, { order: "name", page: 1, size: 3, filter: { users: "10.." } }];
  const all = (d: ReturnType<typeof seeded>) => Promise.all(asks.map((q) => allBoard(d, q)));
  const ranks = async (d: ReturnType<typeof seeded>) => Promise.all((await allBoard(d)).rows.map(async (r) => (await itemPage(d, r.id))!.rank));
  const plain = seeded(), counted = seeded();
  counted.exec(TALLY_SQL);
  expect(await all(counted)).toEqual(await all(plain));
  expect(await ranks(counted)).toEqual(await ranks(plain));
  // a later day: one grew, one is gone from the table; counting again leaves no old count behind
  const [first, second] = (await allBoard(plain)).rows;
  for (const d of [plain, counted]) d.exec(`UPDATE items SET users = users + 7 WHERE id = '${first.id}'; DELETE FROM items WHERE id = '${second.id}';`);
  counted.exec(TALLY_SQL);
  expect(await all(counted)).toEqual(await all(plain));
  expect(await ranks(counted)).toEqual(await ranks(plain));
});
