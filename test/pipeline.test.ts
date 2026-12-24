// The parts of the scan that need no network: slugs, name matching, snapshots, evidence + extra.
import { describe, expect, test } from "bun:test";
import { shardEntries, slugName } from "../src/cws";
import { loadExtra } from "../src/extra";
import { judge } from "../src/judge";
import { matchTerm, parseSnapshot, stats } from "../src/pipeline";
import type { Store } from "../src/store";
import type { Evidence, Item } from "../src/types";

const id = (c: string) => c.repeat(32);
const NOW = 1_800_000_000;
const item = (c: string, name: string, users: number, ageDays: number): Item =>
  ({ id: id(c), name, users, created: NOW - ageDays * 86400, site: `${c}.example.com`, cat: "productivity/tools", rating: null, nr: null });

describe("sitemap", () => {
  test("entries carry id and slug; alternates repeat", () => {
    const xml = `<url><loc>https://chromewebstore.google.com/detail/sound-stickers-for-whatsa/${id("a")}</loc>
      <xhtml:link href="https://chromewebstore.google.com/detail/sound-stickers-for-whatsa/${id("a")}?hl=de"/></url>`;
    expect(shardEntries(xml)).toEqual([[id("a"), "sound-stickers-for-whatsa"]]);
  });
  test("a slug cut at 25 characters loses its last word", () => {
    expect(slugName("sound-stickers-for-whatsa")).toBe("sound stickers for");
    expect(slugName("wiktionary-dictionary")).toBe("wiktionary dictionary");
    expect(slugName("%D0%B0%D0%B1")).toBe("аб");
  });
  test("snapshots with and without slugs", () => {
    expect([...parseSnapshot(`${id("a")}\tx-y\n${id("b")}`)]).toEqual([[id("a"), "x-y"], [id("b"), ""]]);
  });
});

describe("terms", () => {
  test("a term matches names that have all its words", () => {
    const names: [string, string][] = [[id("a"), "sound stickers for whatsapp"], [id("b"), "whatsapp dark mode"], [id("c"), "stickers sound maker"]];
    expect(matchTerm("sound stickers", names)).toEqual({ ids: [id("a"), id("c")], byName: 2 });
    expect(matchTerm("", names)).toEqual({ ids: [], byName: 0 });
  });
  test("then the ones with the term only in their summary, after the name matches", () => {
    const names: [string, string][] = [[id("a"), "muse helper"], [id("b"), "muse export"], [id("c"), "chat saver"]];
    const sums = new Map([[id("a"), "one click muse export to pdf"], [id("b"), "export muse"], [id("c"), "export chats from muse ai"]]);
    expect(matchTerm("muse export", names, sums)).toEqual({ ids: [id("b"), id("a")], byName: 1 }); // c: the words, not in a row
    expect(matchTerm("muse export", names)).toEqual({ ids: [id("b")], byName: 1 });
  });
});

describe("evidence", () => {
  const a = item("a", "Dots Auto Approve", 900, 2), b = item("b", "Auto Approve for Dots", 40, 1);
  const ev: Evidence = { day: "2026-12-18", now: NOW, base: { new: 2, gone: 0, ids: 2, fresh: 2, prev: "", sweepErrors: 0, checkErrors: 0 },
    cats: [], terms: ["dots auto approve"], match: { "dots auto approve": [a.id, b.id] }, capped: {}, items: { [a.id]: a, [b.id]: b } };

  test("judged from name matches alone", () => {
    const [s] = stats(ev);
    expect(s.n).toBe(2);
    expect(s.big_rel).toBe(0);
    expect(judge(s).verdict).toBe("WATCH");
  });
  test("a match on the summary is relevant, and a big one there shows the term is taken", () => {
    const big = { ...item("c", "Agent Toolkit", 50_000, 400), desc: "auto approve every dots step" };
    const e2: Evidence = { ...ev, match: { "dots auto approve": [a.id, b.id, big.id] }, items: { ...ev.items, [big.id]: big } };
    const [s] = stats(e2);
    expect(s.n_rel).toBe(3);
    expect(s.big_rel).toBe(1);
    expect(judge(s).verdict).toBe("SKIP");
  });
  test("the extra source can show the term is taken, and an id counts once", () => {
    const big = { ...item("c", "Agent Toolkit", 50_000, 400), desc: "Auto approve every Dots step" };
    const [s] = stats(ev, { "dots auto approve": [big, a] });
    expect(s.n).toBe(3);
    expect(s.big_rel).toBe(1);
    expect(judge(s).verdict).toBe("SKIP");
  });
  test("extra files are validated", async () => {
    const files: Record<string, string> = { "extra/2026-12-18.json": JSON.stringify({ "Dots Auto Approve": [{ id: id("c"), name: "X", users: "many" }, { id: "nope", name: "Y" }], bad: 3 }) };
    const store = { getText: async (k: string) => files[k] ?? null } as unknown as Store;
    const x = await loadExtra(store, "2026-12-18");
    expect(Object.keys(x)).toEqual(["dots auto approve"]);
    expect(x["dots auto approve"]).toHaveLength(1);
    expect(x["dots auto approve"][0].users).toBeNull();
    expect(await loadExtra(store, "2026-12-17")).toEqual({});
  });
});

describe("user counts in D1", () => {
  test("a row is kept only when the count changed", async () => {
    const { Database } = await import("bun:sqlite");
    const { SCHEMA, usersSql } = await import("../scripts/d1");
    const db = new Database(":memory:");
    db.exec(SCHEMA);
    const a = "a".repeat(32), b = "b".repeat(32);
    db.exec(usersSql("2026-12-19", new Map([[a, 10], [b, 5]])).join("\n"));
    db.exec(usersSql("2026-12-20", new Map([[a, 10], [b, 7]])).join("\n"));
    db.exec(usersSql("2026-12-21", new Map([[a, 12], [b, 7]])).join("\n"));
    const rows = db.query("SELECT id, day, users FROM users ORDER BY id, day").all() as { id: string; day: string; users: number }[];
    expect(rows.map((r) => `${r.id[0]} ${r.day} ${r.users}`)).toEqual(["a 2026-12-19 10", "a 2026-12-21 12", "b 2026-12-19 5", "b 2026-12-20 7"]);
    expect(db.query("SELECT count(*) AS n FROM users_in").get()).toEqual({ n: 0 });
  });
});
