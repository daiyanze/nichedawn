// How the extensions with a term did: the figures, what is said about them, and the two places they are counted.
import { expect, test } from "bun:test";
import { FATE } from "../src/config";
import { fateOf, fateSays, triedOf, type Fate, type Tried } from "../src/fate";
import { fates } from "../src/fates";
import { checkTerm } from "../src/live";
import { goneNames, nameShards, parseNames } from "../src/names";
import type { CatalogItem, Item } from "../src/types";
import { zh } from "../web/shell/zh";

const DAY = 86400, NOW = Date.parse("2026-12-25") / 1000;
const id = (c: string) => c.repeat(32);
const one = (users: number | null, days: number | null, gone = false): Tried => ({ users, created: days === null ? null : NOW - days * DAY, gone });
const item = (c: string, name: string, users: number | null, days: number): Item => ({ id: id(c), name, users, created: NOW - days * DAY, updated: null, rating: null, nr: null, site: null, cat: null });

test("each extension is in one group; no count is under 100, no launch date is never a year", () => {
  const f = fateOf([one(null, 400), one(99, 364), one(100, 365), one(999, 10), one(1000, 800), one(5, null), one(50_000, 900, true)], NOW);
  expect(f).toEqual({ few: 3, some: 2, many: 1, gone: 1, old: 3, oldFew: 1, oldSome: 1 });
  expect(triedOf(f)).toBe(7);
});

const f = (x: Partial<Fate>): Fate => ({ few: 0, some: 0, many: 0, gone: 0, old: 0, oldFew: 0, oldSome: 0, ...x });
const STORE = { few: 325_140, some: 54_618, many: 30_014, old: 192_682, oldFew: 127_452, oldSome: 38_493 };

test("nothing is concluded from too few extensions, or ones too young", () => {
  expect(fateSays(f({}))).toBe("No extension has this term in its name yet");
  expect(fateSays(f({ few: 1 }), STORE)).toBe("Only 1 extension has tried this term, too few to tell");
  expect(fateSays(f({ few: 9, old: 9, oldFew: 9 }), STORE)).toBe("Only 9 extensions have tried this term, too few to tell");
  expect(fateSays(f({ few: 125 }), STORE)).toContain("but none has been out for a year");
  expect(fateSays(f({ few: 20, old: 1 }), STORE)).toContain("but only 1 of them has been");
  expect(fateSays(f({ few: 20, old: FATE.enough - 1 }), STORE)).toContain("too early to tell");
});

test("a term is held against the whole store, and is only worse or better by more than chance", () => {
  const says = (old: number, oldFew: number) => fateSays(f({ few: oldFew, some: old - oldFew, old, oldFew }), STORE);
  expect(says(23, 23)).toBe("Worse than the whole store: 23 extensions with this term have been out for a year or more, and 100% of them still have fewer than 100 users, against 66%");
  expect(says(14, 2)).toStartWith("Better than");
  expect(says(10, 8)).toStartWith("About the same as"); // 80% of ten is nothing unusual
  expect(says(1000, 800)).toStartWith("Worse than");
  expect(fateSays(f({ few: 23, old: 23, oldFew: 23 }))).toStartWith("23 extensions"); // no figure of the store
});

test("every sentence has its Chinese", () => {
  for (const x of [f({}), f({ few: 1 }), f({ few: 9 }), f({ few: 1250 }), f({ few: 20, old: 1 }), f({ few: 20, old: 5 }), f({ few: 23, old: 23, oldFew: 23 }), f({ few: 2, some: 12, old: 14, oldFew: 2 }), f({ few: 8, some: 2, old: 10, oldFew: 8 })]) {
    const cn = zh(fateSays(x, STORE));
    expect(cn).not.toBeNull();
    expect(cn).not.toMatch(/[A-Za-z]/);
  }
});

const known = new Map([item("a", "Tab Export", 20, 500), item("b", "Export all Tabs", 3000, 100), item("c", "Weather", 7, 900), item("d", "Tab Export Old", 40, 800)].map((x) => [x.id, x]));
const snap = new Map([[id("a"), "tab-export"], [id("b"), "export-all-tabs"], [id("c"), "weather"], [id("e"), "tab-export-unread"]]);
const want = f({ few: 1, many: 1, gone: 1, old: 1, oldFew: 1 });

test("the build counts names with every word, plurals too, and the store beside them", () => {
  const all = fates(["tab export", "nothing"], known, (i) => snap.has(i), NOW);
  expect(all.terms).toEqual({ "tab export": want, nothing: f({}) });
  expect(all.store).toEqual({ few: 2, some: 0, many: 1, old: 2, oldFew: 2, oldSome: 0 });
});

test("the instant check counts the same from the name list, without judging by those readings", async () => {
  const catalog = new Map<string, CatalogItem>([[id("a"), { ...known.get(id("a"))!, seen: "2026-12-25", read: "2026-12-25" }]]);
  const rows = nameShards(snap, catalog, 2, known).flatMap(parseNames), gone = parseNames(goneNames(snap, known.values()));
  expect(rows.filter((r) => r.item).map((r) => r.id)).toEqual([id("a")]);
  expect(gone.map((r) => r.id)).toEqual([id("d")]);
  const asked: string[] = [];
  const r = await checkTerm("tab export", { now: NOW, names: async () => ({ day: "2026-12-25", rows, gone, store: STORE }), detail: async (i) => { asked.push(i); return null; } });
  expect(r.fate).toEqual(want);
  expect(r.store).toEqual(STORE);
  expect(r.matched).toBe(3); // the one that left is not matched
  expect(asked.sort()).toEqual([id("b"), id("e")]);
});

test("the instant check knows an extension by its full name, as the build does, where the address is cut short", async () => {
  const all = new Map([["f", "Table Grabber: Copy, Edit and Export to CSV"], ["a", "Tables to CSV"]].map(([c, name]) => [id(c), item(c, name, 20, 500)]));
  const list = new Map([[id("f"), "table-grabber-copy"], [id("a"), "tables-to-csv"]]);
  const rows = nameShards(list, new Map(), 1, all).flatMap(parseNames);
  const r = await checkTerm("table to csv", { now: NOW, names: async () => ({ day: "2026-12-25", rows, store: STORE }), detail: async () => null });
  expect(r.fate).toEqual(fates(["table to csv"], all, () => true, NOW).terms["table to csv"]);
  expect(r.fate!.old).toBe(2);
  expect(r.matched).toBe(1); // what is judged stays as it was
});
