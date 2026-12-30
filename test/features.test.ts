// Openings, alerts, the name list, the instant check and the MCP endpoint: all without network.
import { describe, expect, test } from "bun:test";
import { alertMail, atom, dayAlerts, feedAlerts, slackBody } from "../src/alerts";
import { stat } from "../src/check";
import { CHECK, GAP } from "../src/config";
import { parseItems } from "../src/cws";
import { findGaps } from "../src/gaps";
import { checkTerm, cleanTerm, CheckError, fresh, StoreBusy } from "../src/live";
import { handleMcp, type Tool } from "../src/mcp";
import { nameShards, parseNames } from "../src/names";
import { stats } from "../src/pipeline";
import type { CatalogItem, DayData, Evidence, Item, Verdict } from "../src/types";

const id = (c: string) => c.repeat(32);
const NOW = 1_800_000_000, DAY = 86400;
const item = (c: string, name: string, users: number, ageDays: number, updatedDays?: number): Item =>
  ({ id: id(c), name, users, created: NOW - ageDays * DAY, site: `${c}.example.com`, cat: null, rating: null, nr: null,
    ...(updatedDays === undefined ? {} : { updated: NOW - updatedDays * DAY }) });
const base = { new: 0, gone: 0, ids: 0, fresh: 0, prev: "", sweepErrors: 0, checkErrors: 0 };

describe("detail pages", () => {
  test("the update date sits next to the page's own record", () => {
    const rec = (i: string, name: string) => [i, "icon", name, 4.5, 10, "img", "desc", "https://x.example", 1, null, null, ["productivity/tools"], 1, null, 1200, 1, "img", [NOW - 30 * DAY, 0]];
    const page = [[rec(id("a"), "Tab Sorter"), null, null, null, null, [], "long", [], 1, 1, ["dev@example.com", "1 Street", null, null, null, "Tab Co", null, null, null, null, "u123"], null, null, "1.2.0", [NOW - 3 * DAY, 0], "1MiB", [], null, null, null, null, 1, [rec(id("b"), "Related")]]];
    const html = `<script>AF_initDataCallback({key: 'ds:0', hash: '1', data:${JSON.stringify(page)}, sideChannel: {}});</script>`;
    const got = parseItems(html);
    expect(got.get(id("a"))).toMatchObject({ name: "Tab Sorter", users: 1200, updated: NOW - 3 * DAY, pub: { id: "u123", name: "Tab Co" } });
    expect(JSON.stringify(got.get(id("a")))).not.toContain("example.com\"");
    expect(got.get(id("b"))?.updated).toBeUndefined();
    expect(got.get(id("a"))?.icon).toBeNull(); // "icon" is not an address on Google's image server
  });
  test("the icon address is kept when it is Google's image server", () => {
    const url = "https://lh3.googleusercontent.com/3ZU5aHnsnQ-Q";
    const rec = [id("a"), url, "Tab Sorter", 4.5, 10, "img", "desc", "x.example", 1, null, null, ["productivity/tools"], 1, null, 1200, 1, "img", [NOW, 0]];
    const html = `<script>AF_initDataCallback({key: 'ds:0', hash: '1', data:${JSON.stringify([rec])}, sideChannel: {}});</script>`;
    expect(parseItems(html).get(id("a"))?.icon).toBe(url);
  });
});

describe("openings", () => {
  const ev: Evidence = {
    day: "2026-12-19", now: NOW, base, cats: [], terms: ["tab sorter", "muse export"], capped: {},
    match: { "tab sorter": [id("a"), id("b")], "muse export": [id("c")] },
    items: { [id("a")]: item("a", "Tab Sorter Pro", 8000, 900, GAP.staleDays + 40), [id("b")]: item("b", "Tab Sorter Lite", 50, 3, 1), [id("c")]: item("c", "Muse Export", 2000, 20, 2) },
    gone: [item("d", "Muse Export to PDF", 4000, 60), item("e", "Unrelated Thing", 1500, 300)],
  };
  const gaps = findGaps(ev, stats(ev));
  test("a big leader with no update for a year is stale", () => {
    expect(gaps.filter((g) => g.kind === "stale")).toEqual([{ kind: "stale", term: "tab sorter", id: id("a"), name: "Tab Sorter Pro", users: 8000, days: GAP.staleDays + 40 }]);
  });
  test("a delisted extension is tied to the terms in its name, or listed alone", () => {
    expect(gaps.filter((g) => g.kind === "delisted").map((g) => [g.term, g.name])).toEqual([["muse export", "Muse Export to PDF"], ["", "Unrelated Thing"]]);
  });
  test("a small or recently updated leader is not an opening", () => {
    const s = stat("muse export", [ev.items[id("c")]], NOW);
    expect(findGaps({ ...ev, gone: [], terms: ["muse export"] }, [s])).toEqual([]);
  });
});

describe("alerts", () => {
  const v = (term: string, verdict: Verdict["verdict"], score = 50): Verdict => ({ verdict, score, term, reasons: `why ${term}`, wave_days: 1, newest_days: 0,
    entrants: 2, leader: "", leader_pace: 0, best_follower_pace: 0, max_users_relevant: 0, n_10k_plus: 0, status: "New", early: 50, s_early: 30, s_growth: 0, s_followers: 20, tags: "", growing: 0, rule: 2 });
  const day = (d: string, verdicts: Verdict[], gaps: DayData["gaps"] = []): DayData => ({ day: d, meta: { ...base, checked: 0, go: 0, watch: 0, skip: 0, top: "" }, cats: [], verdicts, entrants: {}, gaps });
  const gap = { kind: "delisted" as const, term: "x <tool>", id: id("d"), name: "X & Tool", users: 4000, days: null };
  const d1 = day("2026-12-18", [v("a", "WATCH"), v("b", "GO"), v("c", "SKIP")]);
  const d2 = day("2026-12-19", [v("a", "GO"), v("b", "WATCH"), v("c", "SKIP"), v("d", "WATCH")], [gap]);
  test("only what is new or upgraded", () => {
    expect(dayAlerts(d2, d1).map((a) => [a.kind, a.term])).toEqual([["GO", "a"], ["WATCH", "d"], ["delisted", "x <tool>"]]);
    expect(dayAlerts(d2, d2)).toEqual([]);
    expect(feedAlerts([d1, d2]).map((a) => a.day)).toEqual(["2026-12-19", "2026-12-19", "2026-12-19", "2026-12-18", "2026-12-18"]);
  });
  test("feed, Slack and e-mail escape what they show", () => {
    const alerts = dayAlerts(d2, d1);
    const xml = atom(alerts, "https://n.example");
    expect(xml).toContain("<title>Delisted: x &lt;tool&gt;</title>");
    expect(xml).toContain('href="https://n.example/app/term?t=d"');
    expect(xml).not.toContain("X & Tool");
    expect(slackBody("2026-12-19", alerts, "https://n.example").text).toContain("<https://n.example/app/term?t=a|a>");
    const m = alertMail(d2, alerts);
    expect(m.subject).toBe("One keyword to build now: a");
    expect(m.html).toContain("X &amp; Tool");
    expect(m.html).toContain("x &lt;tool&gt;");
  });
});

describe("instant check", () => {
  const cat = (x: Item, read: string): CatalogItem => ({ ...x, seen: read, read });
  const snap = new Map([[id("a"), "muse-export"], [id("b"), "export-for-muse-chats-to-"], [id("c"), "weather"], [id("d"), "muse-export-old"]]);
  const catalog = new Map([[id("a"), cat(item("a", "Muse\tExport", 900, 2, 1), "2026-12-19")], [id("d"), cat(item("d", "Muse Export Old", 30, 400), "2026-12-01")]]);
  const rows = nameShards(snap, catalog, 2).flatMap(parseNames);
  const names = async () => ({ day: "2026-12-19", rows });
  test("the name list keeps ids, words and catalog numbers", () => {
    expect(rows.map((r) => r.words)).toEqual(["muse export", "export for muse chats", "weather", "muse export old"]);
    expect(rows[0].item).toMatchObject({ name: "Muse Export", users: 900, read: "2026-12-19" });
    expect(rows[1].item).toBeUndefined();
  });
  test("reads only the pages the scan has not read recently enough", async () => {
    const asked: string[] = [];
    const r = await checkTerm(" Muse  EXPORT ", { names, now: NOW, detail: async (i) => { asked.push(i); return i === id("b") ? item("b", "Export for Muse chats to PDF", 150, 1) : null; } });
    // a: read on the list's day; d: an old extension read 18 days before, within CHECK.staleDays
    expect(asked).toEqual([id("b")]);
    expect(r).toMatchObject({ term: "muse export", matched: 3, counted: 3, read: 1, failed: 0, partial: false, busy: false });
    expect(r.verdict.verdict).toBe("GO");
    expect(r.rows.map((x) => x.name)).toEqual(["Muse Export", "Export for Muse chats to PDF", "Muse Export Old"]);
  });
  test("a young extension needs a reading from the last few days", () => {
    const x = { ...item("e", "Muse Export New", 10, 5), read: "2026-12-15" };
    expect(fresh(x, "2026-12-19", NOW)).toBe(false);
    expect(fresh({ ...x, read: "2026-12-17" }, "2026-12-19", NOW)).toBe(true);
    expect(fresh({ ...x, created: NOW - 400 * DAY }, "2026-12-19", NOW)).toBe(true);
  });
  test("stops reading the store once it throttles, and keeps the readings it has", async () => {
    let calls = 0;
    const many = Array.from({ length: 30 }, (_, k) => ({ id: `${k}`.padStart(32, "a"), words: "muse export" }));
    const r = await checkTerm("muse export", { names: async () => ({ day: "2026-12-19", rows: [...rows, ...many] }), now: NOW,
      detail: async () => { calls++; throw new StoreBusy("HTTP 429"); } });
    expect(calls).toBeLessThanOrEqual(CHECK.connections);
    expect(r).toMatchObject({ busy: true, matched: 33, counted: 2, partial: true });
  });
  test("reads at most CHECK.maxLive pages", async () => {
    let calls = 0;
    const many = Array.from({ length: 40 }, (_, k) => ({ id: `${k}`.padStart(32, "a"), words: "muse export" }));
    await checkTerm("muse export", { names: async () => ({ day: "2026-12-19", rows: many }), now: NOW, detail: async () => { calls++; return null; } });
    expect(calls).toBe(CHECK.maxLive);
  });
  test("without store access the verdict is marked as a first look", async () => {
    const r = await checkTerm("muse export", { names, now: NOW });
    expect(r).toMatchObject({ matched: 3, counted: 2, read: 0, partial: true });
  });
  test("terms that cannot be checked", () => {
    expect(() => cleanTerm("?")).toThrow(CheckError);
    expect(() => cleanTerm("a b c d e f g")).toThrow(CheckError);
    expect(cleanTerm("GPT-6.1  usage")).toBe("gpt 6.1 usage");
  });
});

describe("mcp", () => {
  const tools: Tool[] = [{ name: "echo", description: "", inputSchema: { type: "object", properties: {} }, run: async (a) => { if (a.fail) throw new Error("nope"); return a; } }];
  const call = async (body: unknown) => { const r = await handleMcp(new Request("https://n.example/mcp", { method: "POST", body: JSON.stringify(body) }), tools); return { status: r.status, body: r.status === 202 ? null : await r.json() as any }; };
  test("initialize, list and call", async () => {
    expect((await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } })).body.result.protocolVersion).toBe("2025-03-26");
    expect((await call({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    expect((await call({ jsonrpc: "2.0", id: 2, method: "tools/list" })).body.result.tools).toEqual([{ name: "echo", description: "", inputSchema: { type: "object", properties: {} } }]);
    expect((await call({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo", arguments: { x: 1 } } })).body.result.content[0].text).toBe('{"x":1}');
    expect((await call({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "echo", arguments: { fail: true } } })).body.result.isError).toBe(true);
    expect((await call({ jsonrpc: "2.0", id: 5, method: "nope" })).body.error.code).toBe(-32601);
    expect((await handleMcp(new Request("https://n.example/mcp"), tools)).status).toBe(405);
  });
});

describe("brief and prototype prompt", () => {
  const { makeBrief, prototypePrompt } = require("../src/brief") as typeof import("../src/brief");
  const { judge } = require("../src/judge") as typeof import("../src/judge");
  const pub = (i: string) => ({ id: "u" + i, name: "Pub " + i });
  const its: Item[] = [
    { ...item("a", "Claude Export to PDF", 900, 3, 2), rating: 2.9, nr: 40, cat: "productivity/tools", pub: pub("1") },
    { ...item("b", "Claude Export PDF & Markdown", 120, 2, 1), site: null, pub: pub("2") },
    { ...item("c", "Export Claude chats to Markdown", 15, 1, 1), pub: pub("3") },
  ];
  const s = stat("claude export", its, NOW);
  const b = makeBrief(s, Object.fromEntries(its.map((x) => [x.id, x])), judge(s), NOW);
  test("the brief is read off the store data", () => {
    expect(b).toMatchObject({ term: "claude export", verdict: "GO", host: "claude", category: "productivity/tools", matched: 3, entrants: 3, wave_days: 3, days_left: 42, growing: 2, rule: 2 });
    expect(b.rivals.map((r) => [r.name, r.users, r.publisher])[0]).toEqual(["Claude Export to PDF", 900, "Pub 1"]);
    expect(b.weak).toEqual(["The biggest one has only 900 users.", "The leader is rated 2.9 from 40 ratings."]);
    expect(b.hints).toEqual(["markdown", "pdf"]);
  });
  test("the prompt carries the term, the rivals and the limits", () => {
    const p = prototypePrompt(b);
    expect(p).toContain('Build a Chrome extension for the search term "claude export".');
    expect(p).toContain("- Claude Export to PDF: 900 users, launched 3 days ago, rated 2.9, last update 2 days ago");
    expect(p).toContain("Manifest V3 only");
    expect(p).toContain("limit host permissions to the pages of claude");
    expect(p).toContain("## What makes mine different");
  });
  test("a term nobody has", () => {
    const e = stat("zzz", [], NOW);
    const nb = makeBrief(e, {}, judge(e), NOW);
    expect(nb).toMatchObject({ matched: 0, wave_days: null, days_left: null, weak: ["No extension has this term in its name yet."] });
    expect(prototypePrompt(nb)).toContain("No new extension uses this term in its name yet.");
  });
});

describe("low-rated leader", () => {
  const { lowRatedLeader } = require("../src/gaps") as typeof import("../src/gaps");
  const big = { ...item("a", "Tab Sorter Pro", 8000, 900), rating: 2.84, nr: 120 };
  test("a big leader rated under 3.5 is an opening", () => {
    expect(lowRatedLeader(stat("tab sorter", [big], NOW), { [big.id]: big })).toEqual({ kind: "low_rating", term: "tab sorter", id: big.id, name: "Tab Sorter Pro", users: 8000, days: null, rating: 2.8, ratings: 120 });
  });
  test("not with few ratings, a good rating or few users", () => {
    for (const x of [{ ...big, nr: 4 }, { ...big, rating: 4.2 }, { ...big, users: 300 }]) expect(lowRatedLeader(stat("tab sorter", [x], NOW), { [x.id]: x })).toBeNull();
  });
});

describe("publishers", () => {
  const { devIndex } = require("../src/devs") as typeof import("../src/devs");
  const c = (ch: string, name: string, users: number, age: number, p: string): CatalogItem => ({ ...item(ch, name, users, age), pub: { id: p, name: "Pub " + p }, seen: "2026-12-19", read: "2026-12-19" });
  test("grouped by publisher; many empty launches in a month is bulk", () => {
    const farm = "abcde".split("").map((ch, i) => c(ch, `PDF tool ${i}`, i, i + 1, "farm"));
    const got = devIndex([...farm, c("f", "Solo", 900, 3, "solo"), c("g", "Good one", 5000, 10, "ok"), c("h", "Good two", 800, 400, "ok"), { ...c("i", "No pub", 1, 1, "x"), pub: null }], NOW);
    expect(got.map((d) => [d.id, d.recent, d.bulk, d.items.length])).toEqual([["farm", 5, true, 3], ["ok", 1, false, 2]]);
  });
});

describe("weekly", () => {
  const { weekly } = require("../src/weekly") as typeof import("../src/weekly");
  const v = (term: string, verdict: Verdict["verdict"], score: number): Verdict => ({ verdict, score, term, reasons: "why", wave_days: 1, newest_days: 0, entrants: 1, leader: "", leader_pace: 0, best_follower_pace: 0, max_users_relevant: 0, n_10k_plus: 0, status: "New", early: 50, s_early: 30, s_growth: 0, s_followers: 20, tags: "", growing: 0, rule: 2 });
  const day = (d: string, verdicts: Verdict[], n: number): DayData => ({ day: d, meta: { ...base, new: n, gone: 2, checked: 0, go: 0, watch: 0, skip: 0, top: "" }, cats: [], verdicts, entrants: {}, gaps: [] });
  const now = (term: string, verdict: string, score: number, seen = "2026-12-19") => ({ term, verdict, score, reasons: `${term} now`, seen });
  test("the last seven days, one line per term, leaders that grew", () => {
    const days = [day("2026-12-10", [v("old", "GO", 90)], 500), day("2026-12-18", [v("a", "WATCH", 40)], 100), day("2026-12-19", [v("a", "GO", 70), v("b", "WATCH", 35)], 200)];
    const idx = { a: { "2026-12-18": [1, 40, 40, 0, "W", 40], "2026-12-19": [2, 300, 260, 0, "G", 70] }, big: { "2026-12-18": [1, 9, 20000, 1, "S", 0], "2026-12-19": [1, 9, 30000, 1, "S", 0] } } as unknown as import("../src/types").TermIndex;
    const w = weekly(days, idx, [now("a", "GO", 72), now("b", "WATCH", 35), now("old", "GO", 90)])!;
    expect(w).toMatchObject({ from: "2026-12-13", to: "2026-12-19", days: 2, new_extensions: 300, delisted: 4 });
    expect(w.terms.map((a) => [a.term, a.kind, a.day, a.read])).toEqual([["a", "GO", "2026-12-18", "2026-12-19"], ["b", "WATCH", "2026-12-19", "2026-12-19"]]);
    expect(w.heating).toEqual([{ term: "a", from: 40, to: 260, gain: 220, days: 2 }]);
    expect(weekly([], {}, [])).toBeNull();
  });
  test("a term's call, score and reasons are the latest scan's, and its day the first it was called", () => {
    // a day's own file leaves most Skips out: "fell" is not in the last one
    const days = [day("2026-12-17", [v("fell", "WATCH", 70), v("unread", "WATCH", 29)], 1), day("2026-12-18", [v("fell", "GO", 80)], 1), day("2026-12-19", [v("never", "SKIP", 0)], 1)];
    expect(weekly(days, {}, [now("fell", "SKIP", 11), now("never", "SKIP", 60), now("unread", "WATCH", 9, "2026-12-17")], { unread: { "2026-12-17": ["New", 50], "2026-12-19": ["New", 60] }, fell: { "2026-12-17": ["New", 70], "2026-12-19": ["New", 11] } })!.terms).toEqual([
      { day: "2026-12-17", kind: "WATCH", term: "unread", score: 9, text: "unread now", read: "2026-12-17", scores: [50] },
      { day: "2026-12-17", kind: "SKIP", term: "fell", score: 11, text: "fell now", read: "2026-12-19", scores: [70, 11] },
    ]);
  });
});
