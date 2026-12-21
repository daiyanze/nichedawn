// The data table's own rules: the view in the address, the filters, and sorting and paging rows in the page.
import { expect, test } from "bun:test";
import { localRows, passes, stepFor, viewFromUrl, viewToUrl, type Col } from "../web/lib/tableview";

interface R { name: string; users: number | null; day: string | null; kind: string }
const rows: R[] = [
  { name: "Alpha PDF", users: 500, day: "2026-12-01", kind: "a" },
  { name: "beta", users: null, day: "2025-06-30", kind: "b" },
  { name: "Gamma pdf tool", users: 20, day: null, kind: "a" },
  { name: "Delta", users: 9000, day: "2026-11-15", kind: "b" },
];
const cols: Col<R>[] = [
  { key: "name", label: "name", type: "text", value: (r) => r.name, cell: (r) => r.name },
  { key: "users", label: "users", type: "num", value: (r) => r.users, cell: () => "" },
  { key: "day", label: "day", type: "date", value: (r) => r.day, cell: () => "" },
  { key: "kind", label: "kind", type: "cat", value: (r) => r.kind, cell: () => "" },
  { key: "note", label: "note", sort: false, cell: () => "" },
];

test("filters: words, a range with either end open, a day given in part, one choice", () => {
  expect(passes("text", "PDF", "alpha pdf")).toBe(true);
  expect(passes("num", "100..", 99)).toBe(false);
  expect(passes("num", "..100", 99)).toBe(true);
  expect(passes("num", "nope..100", 99)).toBe(true);
  expect(passes("num", "1..", null)).toBe(false);
  expect(passes("date", "2026-11..2026-11", "2026-11-30")).toBe(true);
  expect(passes("date", "..2025", "2026-01-01")).toBe(false);
  expect(passes("cat", "a", "a")).toBe(true);
  expect(passes("cat", "", "b")).toBe(true);
});

test("rows in the page: filtered, sorted with blanks last both ways, paged", async () => {
  const load = localRows(rows, cols);
  const v = (o: object) => ({ order: "users", dir: "desc" as const, page: 0, filter: {}, ...o });
  expect((await load(v({}), 25)).rows.map((r) => r.name)).toEqual(["Delta", "Alpha PDF", "Gamma pdf tool", "beta"]);
  expect((await load(v({ dir: "asc" }), 25)).rows.map((r) => r.name)).toEqual(["Gamma pdf tool", "Alpha PDF", "Delta", "beta"]);
  const f = await load(v({ filter: { name: "pdf", users: "100.." } }), 25);
  expect([f.matched, f.rows.map((r) => r.name)]).toEqual([1, ["Alpha PDF"]]);
  const p = await load(v({ page: 5 }), 3);
  expect([p.page, p.rows.length, p.matched]).toEqual([1, 1, 4]);
  expect(p.facets!.kind).toEqual([["a", 2], ["b", 2]]);
});

test("the view in the address: defaults left out, unknown columns ignored, page counted from 1", () => {
  const all = cols as Col<unknown>[];
  const v = viewFromUrl(new URLSearchParams("order=day&dir=asc&page=3&f.name=pdf&f.nope=1"), all, "users", "desc");
  expect(v).toEqual({ order: "day", dir: "asc", page: 2, filter: { name: "pdf" } });
  expect(viewFromUrl(new URLSearchParams("order=note"), all, "users", "desc").order).toBe("users");
  expect(viewToUrl(v, new URLSearchParams("b=new&page=9"), "users", "desc").toString()).toBe("b=new&order=day&dir=asc&page=3&f.name=pdf");
  expect(viewToUrl({ order: "users", dir: "desc", page: 0, filter: {} }, new URLSearchParams("b=new&f.x=1"), "users", "desc").toString()).toBe("b=new");
});

test("▲ ▼ in a number filter move by a step that suits the number", () => {
  expect([0, 99, 100, 1234, 1000, 25000].map(stepFor)).toEqual([1, 1, 10, 100, 100, 1000]);
});
