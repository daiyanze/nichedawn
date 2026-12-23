// An extension's Firefox version: which add-on counts as the same, and what is asked of Mozilla about it.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ITEMS_SCHEMA, upsertSql } from "../src/backfill";
import { featuresOf } from "../src/features";
import type { Db } from "../src/items";
import { STORES_SCHEMA, storeItemsSql } from "../src/stores";
import { firefoxOf, lowRatings, ownHost, pick, product, same } from "../src/twin";
import { zh } from "../web/shell/zh";

const id = (c: string) => c.repeat(32);
const side = (name: string, site: string | null = null, publisher: string | null = null) => ({ name, site, publisher });

test("the product's name and the maker's own site", () => {
  expect(product("Grammarly: AI Writing Assistant")).toBe("grammarly");
  expect(product("Adblock Plus - free ad blocker")).toBe("adblock plus");
  expect(ownHost("http://www.grammarly.com/x")).toBe("grammarly.com");
  expect(ownHost("someone.github.io")).toBeNull();
  expect(ownHost("not a site")).toBeNull();
});

test("the same one needs the name and the site or publisher", () => {
  const a = side("Grammarly: AI Writing Assistant and Grammar Checker App", "grammarly.com");
  expect(same(a, side("Grammarly: AI Writing and Grammar Checker App", "http://grammarly.com"))).toBe(true);
  expect(same(a, side("Grammarly: a theme", "https://other.example"))).toBe(false);
  expect(same(side("Zoom Scheduler", "zoom.us"), side("Zoom Chat", "https://zoom.us"))).toBe(false);
  expect(same(side("Bitwarden Password Manager", null, "Bitwarden Inc."), side("Bitwarden Password Manager", null, "Bitwarden, Inc"))).toBe(true);
  expect(same(side("Dark Mode", "github.com"), side("Dark Mode", "https://github.com/x"))).toBe(false);
  expect(same(side("ダークモード", "a.example"), side("夜間", "a.example"))).toBe(false);
});

test("several that fit are told apart by the full name, or there is no answer", () => {
  const x = side("Foo: tabs", "foo.example"), b = side("Foo: notes", "foo.example"), c = side("Foo: tabs", "foo.example");
  expect(pick(x, [b, c])).toBe(c);
  expect(pick(side("Foo", "foo.example"), [b, c])).toBeNull();
});

function db(): Db {
  const d = new Database(":memory:");
  d.exec(ITEMS_SCHEMA + STORES_SCHEMA);
  for (const sql of upsertSql([[id("a"), "Foo: save tabs", 9000, 4, 80, "x", "2020-01-01", "2026-01-01", "foo.example", "p", "", "2026-12-20"], [id("b"), "Lonely", 5, 4, 1, "x", "2020-01-01", "2026-01-01", "foo.example", "p", "", "2026-12-20"]] as never)) d.exec(sql);
  const item = (n: string, name: string) => ({ id: n, slug: `s${n}`, name, summary: "", users: 5, weekly: 1, rating: 3.9, ratings: 40, created: null, updated: null, site: "https://foo.example/", publisher: "Ann" });
  for (const sql of storeItemsSql("firefox", [item("1", "Foo - tabs, saved"), item("2", "Food"), item("3", "Foo Bar")], "2026-12-23")) d.exec(sql);
  return { prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) };
}

test("the answer: the add-on with its low ratings, or null", async () => {
  const asked: string[] = [];
  const low = async (n: string) => { asked.push(n); return { one: 4, two: 2 }; };
  expect(await firefoxOf(db(), id("a"), low)).toEqual({ firefox: { name: "Foo - tabs, saved", slug: "s1", users: 5, rating: 3.9, ratings: 40, low: { one: 4, two: 2 } } });
  expect(await firefoxOf(db(), id("b"), low)).toEqual({ firefox: null });
  expect(asked).toEqual(["1"]);
  expect(firefoxOf(db(), "x")).rejects.toThrow("Not an extension id.");
});

test("Mozilla is asked for the counts, not for reviews, and left alone after it asks for quiet", async () => {
  const urls: string[] = [];
  const says = (r: Response) => (async (u: string) => { urls.push(u); return r; }) as unknown as typeof fetch;
  expect(await lowRatings("7", says(Response.json({ ratings: { grouped_counts: { 1: 4, 2: 0 } } })))).toEqual({ one: 4, two: 0 });
  expect(urls[0]).toContain("/addons/addon/7/");
  expect(await lowRatings("7", says(Response.json({})))).toBeNull();
  const t = Date.now();
  expect(await lowRatings("7", says(new Response("", { status: 429 })), t)).toBeNull();
  expect(await lowRatings("7", says(Response.json({})), t + 60_000)).toBeNull();
  expect(urls.length).toBe(3);
});

test("open with the extension page, and in Chinese", () => {
  expect(featuresOf("/api/firefox")).toEqual(["extension"]);
  expect(zh("1,234 with 1 star")).toBe("1,234 条 1 星");
  expect(zh("20 with 2 stars")).toBe("20 条 2 星");
  expect(zh("9.4k ratings")).not.toBeNull();
});
