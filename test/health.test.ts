// The scan's self-checks and the Worker's watchdog; no network.
import { describe, expect, test } from "bun:test";
import { dayHealth, sentinelFaults, sentinelVerdict, shrinkFault, SENTINELS, type DayCounts, type SentinelResult } from "../src/health";
import { send, staleMessage, tokyoDay, watch } from "../src/watch";
import type { Item } from "../src/types";

const s = SENTINELS[0];
const good: Item = { id: s.id, name: "Bitwarden Password Manager", rating: 2.7, nr: 8318, site: null, cat: "make_chrome_yours/privacy", users: 7_000_000, created: s.created, updated: 1797538163, pub: { id: s.pub, name: "Bitwarden Inc." } };
const counts = (over: Partial<DayCounts> = {}): DayCounts => ({ ids: 415_000, prevIds: 414_500, new: 1244, details: { pages: 1244, errors: 42 }, lookups: { pages: 241, errors: 10 }, refresh: { pages: 25_000, read: 24_300, errors: 120 }, ...over });

describe("sentinels", () => {
  test("a page read as known has no faults", () => expect(sentinelFaults(s, good)).toEqual([]));
  test("fields read from the wrong place are named", () => {
    expect(sentinelFaults(s, undefined)).toEqual(["no record in the page"]);
    const f = sentinelFaults(s, { ...good, created: 1700000000, users: 42, updated: null, pub: null });
    expect(f.length).toBe(4);
    expect(f[0]).toContain("created");
  });
  test("one sentinel may fail; more stop the scan, and the reason tells a redesign from a refusal", () => {
    const ok = (name: string): SentinelResult => ({ id: name, name, faults: [] });
    const wrong = (name: string): SentinelResult => ({ id: name, name, faults: ["created 1, expected 2"] });
    const unread = (name: string): SentinelResult => ({ id: name, name, fetchError: "HTTP 429", faults: [] });
    expect(sentinelVerdict([ok("a"), ok("b"), ok("c"), ok("d"), ok("e"), wrong("f")])).toBeNull();
    expect(sentinelVerdict([ok("a"), ok("b"), ok("c"), ok("d"), unread("e"), wrong("f")])).toBeNull();
    expect(sentinelVerdict([ok("a"), ok("b"), ok("c"), wrong("d"), wrong("e"), wrong("f")])).toContain("page format");
    expect(sentinelVerdict([ok("a"), unread("b"), unread("c"), unread("d"), unread("e"), wrong("f")])).toContain("not answering");
    expect(sentinelVerdict([])).toBeNull();
  });
});

describe("day health", () => {
  test("an ordinary day is healthy", () => expect(dayHealth("2026-12-20", counts())).toMatchObject({ ok: true, problems: [], notes: [] }));
  test("a sitemap that lost more than 5% is a partial list; a small change is not", () => {
    expect(shrinkFault(380_000, 415_000)).toContain("partial");
    expect(shrinkFault(414_000, 415_000)).toBeNull();
    expect(shrinkFault(415_000, 0)).toBeNull();
  });
  test("a day with nothing new is a problem, except the first one", () => {
    expect(dayHealth("d", counts({ new: 0 })).problems[0]).toContain("no new extensions");
    expect(dayHealth("d", counts({ new: 0, prevIds: 0 })).ok).toBe(true);
  });
  test("failed pages over 10% and a refused re-read are problems; running out of time is a note", () => {
    expect(dayHealth("d", counts({ details: { pages: 1000, errors: 150 } })).problems[0]).toContain("new extensions");
    expect(dayHealth("d", counts({ details: { pages: 20, errors: 15 } })).ok).toBe(true); // too few pages to say
    expect(dayHealth("d", counts({ ids: 500_000 })).problems[0]).toContain("grew");
    const refused = dayHealth("d", counts({ refresh: { pages: 25_000, read: 3000, errors: 60, stopped: "batch 31: 60 of 100 pages failed (HTTP 429)" } }));
    expect(refused.ok).toBe(false);
    expect(refused.problems[0]).toContain("refused");
    const late = dayHealth("d", counts({ refresh: { pages: 25_000, read: 20_000, errors: 5, stopped: "out of time at batch 200" } }));
    expect(late.ok).toBe(true);
    expect(late.notes.length).toBe(1);
  });
});

describe("watchdog", () => {
  const at = Date.parse("2026-12-20T00:30:00Z"); // 09:30 in Tokyo
  const db = (day: string | null, fail = false) => ({ prepare: () => ({ bind: () => ({ all: async <T>() => { if (fail) throw new Error("D1_ERROR: no such table: days"); return { results: [{ day }] as T[] }; } }) }) });
  test("the day is counted in Tokyo", () => expect(tokyoDay(Date.parse("2026-12-19T21:30:00Z"))).toBe("2026-12-20"));
  test("today's scan in the database: silence", async () => {
    expect(staleMessage("2026-12-20", at)).toBeNull();
    expect(await watch({ DB: db("2026-12-20") }, at)).toEqual({ stale: false, sent: [] });
  });
  test("a scan that ran and could not be saved says why", async () => {
    const said = { prepare: (q: string) => ({ bind: () => ({ all: async <T>() => ({ results: [q.includes("FROM runs") ? { said: "Not saved to the database: statement too long" } : { day: "2026-12-19" }] as T[] }) }) }) };
    let text = "";
    await watch({ DB: said, SLACK_WEBHOOK_URL: "https://hooks.example/x" }, at, (async (_: string, o: RequestInit) => { text = String(o.body); return new Response("ok"); }) as unknown as typeof fetch);
    expect(text).toContain("The scan ran, and stopped with: Not saved to the database: statement too long.");
  });
  test("a missing day is said over every channel there is", async () => {
    expect(staleMessage("2026-12-18", at)?.text).toContain("2 days old");
    const calls: string[] = [];
    const post = (async (url: string | URL | Request) => { calls.push(String(url)); return new Response("ok"); }) as typeof fetch;
    const r = await watch({ DB: db("2026-12-19"), SLACK_WEBHOOK_URL: "https://hooks.example/x", EMAIL: { send: async (m: { to: string[] }) => { calls.push(m.to.join()); } }, ALERT_EMAIL_TO: "b@example.com" }, at, post);
    expect(r).toEqual({ stale: true, sent: ["slack", "email"] });
    expect(calls).toEqual(["https://hooks.example/x", "b@example.com"]);
    expect((await watch({ DB: db(null, true) }, at, post)).stale).toBe(true);
    expect(await send({}, { title: "x", text: "y" }, post)).toEqual([]);
  });
});
