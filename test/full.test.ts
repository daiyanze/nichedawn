import { expect, test } from "bun:test";
import { addCatalog, addCsv, csvRows, loadSummaries } from "../src/full";
import type { Store } from "../src/store";
import { capMatches, current } from "../src/pipeline";
import { parseCsv } from "../src/csv";
import { devIndex } from "../src/devs";
import { find } from "../src/terms";
import type { CatalogItem, Item } from "../src/types";

const A = "a".repeat(32), B = "b".repeat(32), C = "c".repeat(32);
const HEAD = "id,name,users,rating,ratings,category,created,updated,site,publisher,summary,read";

test("csvRows reads what parseCsv reads, quotes and line breaks included", () => {
  const text = `${HEAD}\n${A},Plain,10,,,productivity/tools,2026-01-02,,,p1,one line,2026-12-19\r\n${B},"Quoted, with ""marks""",5,4.5,2,,2025-05-05,,,,"two\nlines",2026-12-19\n`;
  expect([...csvRows(text)]).toEqual(parseCsv(text).filter((r) => r.length > 1));
});

test("the newest reading wins, the catalog's publisher name is kept", () => {
  const m = new Map<string, CatalogItem>();
  addCsv(m, `${HEAD}\n${A},Old name,10,,,productivity/tools,2026-01-02,,,p1,,2026-12-19\n${B},Bee,7,,,,2025-05-05,,,p2,,2026-12-19\n`);
  addCsv(m, `${HEAD}\n${A},New name,20,,,productivity/tools,2026-01-02,,,p1,,2026-12-20\n${B},Stale,1,,,,2025-05-05,,,p2,,2026-12-01\nnot-an-id,x,1,,,,,,,,,2026-12-20\n`);
  expect(m.size).toBe(2);
  expect([m.get(A)!.name, m.get(A)!.users, m.get(A)!.created]).toEqual(["New name", 20, Date.parse("2026-01-02T00:00:00Z") / 1000]);
  expect(m.get(B)!.name).toBe("Bee");
  addCatalog(m, [{ ...m.get(B)!, pub: { id: "p2", name: "Bee Labs" }, read: "2026-12-10" }, { id: C, name: "Sea", users: 3, rating: null, nr: null, site: null, cat: null, created: null, seen: "2026-12-20", read: "2026-12-20" }]);
  expect(m.get(B)!.name).toBe("Bee"); // the CSV's reading is newer
  expect(m.get(B)!.pub).toEqual({ id: "p2", name: "Bee Labs" });
  expect(m.get(C)!.name).toBe("Sea");
});

const it = (id: string, users: number | null, created: string, read = "2026-12-20"): CatalogItem =>
  ({ id, name: id, users, rating: null, nr: null, site: null, cat: null, created: Date.parse(created + "T00:00:00Z") / 1000, seen: read, read });

test("a capped term keeps its biggest extensions, whatever their age, then the newest", () => {
  const known = new Map([it("old-big", 50000, "2020-01-01"), it("old-small", 3, "2020-01-01"), it("n1", 1, "2026-12-01"), it("n2", 1, "2026-12-10"), it("n3", 1, "2026-12-15")].map((x) => [x.id, x]));
  expect(capMatches([...known.keys()], known, 3, 1)).toEqual(["old-big", "n2", "n3"]);
});

test("past the biggest, name matches come before summary-only ones, newest first in each", () => {
  const known = new Map([it("old-big", 50000, "2020-01-01"), it("n1", 1, "2026-12-01"), it("s1", 1, "2026-12-18"), it("n2", 1, "2026-12-10")].map((x) => [x.id, x]));
  expect(capMatches(["old-big", "n1", "n2", "s1"], known, 3, 1, 3)).toEqual(["old-big", "n1", "n2"]);
});

test("summaries: the newest reading's words, by id", async () => {
  const files: Record<string, string> = {
    "backfill/items-a.csv": `${HEAD}\n${A},A,1,,,,,,,,"Export your Muse chats, fast",2026-12-19\n${B},B,1,,,,,,,,,2026-12-19\n`,
    "runs/2026-12-20/refresh.csv": `${HEAD}\n${A},A,1,,,,,,,,Save Muse to PDF,2026-12-20\n`,
  };
  const st = { list: async (p: string) => Object.keys(files).filter((k) => k.startsWith(p)), getText: async (k: string) => files[k] ?? null } as unknown as Store;
  const s = await loadSummaries(st);
  expect([...s]).toEqual([[A, "save muse to pdf"]]);
});

test("a reading stands for today's while recent enough", () => {
  const now = Date.parse("2026-12-20T00:00:00Z") / 1000;
  expect(current(it("x", 1, "2026-12-10", "2026-12-19"), "2026-12-20", now)).toBe(true);
  expect(current(it("x", 1, "2026-12-10", "2026-12-17"), "2026-12-20", now)).toBe(false); // young: yesterday at the latest
  expect(current(it("x", 1, "2025-01-01", "2026-12-13"), "2026-12-20", now)).toBe(true);
  expect(current(it("x", 1, "2025-01-01", "2026-12-11"), "2026-12-20", now)).toBe(false);
});

test("publishers come from the store's publisher ids: one with many listings is one publisher", () => {
  const now = Date.parse("2026-12-20T00:00:00Z") / 1000;
  const x = (id: string, name: string, pub: string): Item => ({ id, name, users: 50, rating: null, nr: null, site: null, cat: "productivity/tools", created: now - 5 * 86400, pub: { id: pub, name: null } });
  const one = [x("a", "Zorblat One", "p"), x("b", "Zorblat Two", "p"), x("c", "Zorblat Three", "p")];
  expect(find(one, now).map((c) => c.term)).not.toContain("zorblat");
  expect(find([...one.slice(0, 2), x("c", "Zorblat Three", "q"), x("d", "Zorblat Four", "r")], now).map((c) => c.term)).toContain("zorblat");
});

test("only publishers with a launch in the last 30 days are listed, with their count over the whole store", () => {
  const now = Date.parse("2026-12-20T00:00:00Z") / 1000;
  const p = (id: string, pub: string, users: number, created: string): CatalogItem => ({ ...it(id, users, created), pub: { id: pub, name: null } });
  const got = devIndex([p("a", "busy", 10, "2026-12-15"), p("b", "busy", 9000, "2019-01-01"), p("c", "busy", 1, "2018-01-01"), p("d", "idle", 5, "2020-01-01"), p("e", "idle", 5, "2021-01-01")], now, 2);
  expect(got.map((d) => [d.id, d.recent, d.n, d.most, d.items.map((i) => i.id)])).toEqual([["busy", 1, 3, 9000, ["a", "b"]]]);
});

test("a word with letters outside a to z is a break in a name, not cut into fragments", () => {
  const { grams } = require("../src/terms") as typeof import("../src/terms");
  expect([...grams("Tolkora – Dịch phụ đề trực tiếp cho video")]).toEqual(["tolkora", "video", "cho video"]);
  expect(grams("Chess.com Helper")).toContain("chess.com helper");
  expect(grams("GPT-6.1 Usage")).toContain("gpt 6.1 usage");
});
