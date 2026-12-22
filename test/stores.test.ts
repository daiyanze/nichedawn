// Firefox next to Chrome: the add-ons API reader, and the same SQL the script and the Worker run on D1, here on an in-memory SQLite.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { amoItem, amoPages, midDay, readAll, text, words, type Page } from "../src/amo";
import type { Db } from "../src/items";
import { isOpen, itemsPageSql, wholeTerm, matchSql, pattern, ports, staleSql, storeItemsSql, STORES_SCHEMA, storeUrl, termStores, termStoresSql, type Match, type MatchItem } from "../src/stores";
import { matchTerms } from "../scripts/match";
import { zh } from "../web/shell/zh";

const raw = (id: number, name: string, users: number, created = "2026-12-01T10:00:00Z", summary = "") => ({
  id, slug: `s${id}`, name: { "en-US": name }, summary: { "en-US": summary }, default_locale: "en-US", average_daily_users: users, weekly_downloads: 3,
  ratings: { average: 4.5, count: 2 }, created, last_updated: created, homepage: { url: { "en-US": "https://a.example/" } }, authors: [{ name: "Ann" }],
});

test("a result of the API becomes a row; a listing in another language keeps its own name", () => {
  expect(amoItem(raw(7, "Claude Export", 163))).toEqual({ id: "7", slug: "s7", name: "Claude Export", summary: "", users: 163, weekly: 3, rating: 4.5, ratings: 2,
    created: "2026-12-01", updated: "2026-12-01", site: "https://a.example/", publisher: "Ann" });
  expect(text({ ru: "Саундклауд", "en-US": null }, "ru")).toBe("Саундклауд");
  expect(amoItem({ id: 1, name: {} })).toBeNull();
  expect(words("Tab-Manager 2.0!")).toBe(" tab manager 2.0 ");
});

test("a range over the window is split by day until each part fits, and every page of a part is read", async () => {
  const all = Array.from({ length: 230 }, (_, i) => raw(i + 1, `X ${i}`, i, `2026-12-${String(1 + (i % 4)).padStart(2, "0")}T00:00:00Z`));
  const asked: string[] = [];
  const page = async (from: string, to: string, n: number): Promise<Page> => {
    asked.push(`${from}..${to}#${n}`);
    const hit = all.filter((x) => x.created.slice(0, 10) >= from && x.created.slice(0, 10) < to);
    return { count: hit.length, page_count: Math.ceil(hit.length / 50), results: hit.slice((n - 1) * 50, n * 50) };
  };
  const got = await readAll(page, "2026-12-01", "2026-12-05", { window: 100, pageSize: 50 });
  expect(got.items.size).toBe(230);
  expect(got.counted).toBe(230);
  expect(got.errors).toBe(0);
  expect(asked).toContain("2026-12-01..2026-12-02#2");
  expect(midDay("2026-12-01", "2026-12-05")).toBe("2026-12-03");
  expect(midDay("2026-12-01", "2026-12-02")).toBe("2026-12-01");
});

test("a failed page is counted, not fatal", async () => {
  const got = await readAll(async (_a, _b, n) => (n === 2 ? null : { count: 120, page_count: 3, results: [raw(n, `N${n}`, 1)] }), "2026-01-01", "2026-01-02");
  expect(got.errors).toBe(1);
  expect(got.items.size).toBe(2);
});

test("the fetcher waits out a short throttle and gives up on a long one", async () => {
  const waits: number[] = [];
  let calls = 0;
  const f = (async () => (++calls === 1
    ? new Response('{"detail":"Request was throttled. Expected available in 3 seconds."}', { status: 429 })
    : Response.json({ count: 0, page_count: 0, results: [] }))) as unknown as typeof fetch;
  expect(await amoPages(f, async (ms) => void waits.push(ms))("2026-01-01", "2026-01-02", 1)).toEqual({ count: 0, page_count: 0, results: [] });
  expect(waits).toContain(4000);
  const long = (async () => new Response('{"detail":"Request was throttled. Expected available in 11595 seconds."}', { status: 429 })) as unknown as typeof fetch;
  expect(amoPages(long, async () => {})("2026-01-01", "2026-01-02", 1)).rejects.toThrow("11595");
});

function db() {
  const d = new Database(":memory:");
  const api: Db = { prepare: (sql) => ({ bind: (...v) => ({ all: async <T>() => ({ results: d.query(sql).all(...(v as string[])) as T[] }) }) }) };
  return { d, api };
}

test("terms are matched on their words in a row, in the name or the summary, and the open ones are listed", async () => {
  const { d, api } = db();
  const items = [raw(1, "Exporter for Claude", 5000), raw(2, "Claude Export to PDF", 40, "2026-11-02T00:00:00Z"), raw(3, "Notes", 9, "2026-10-01T00:00:00Z", "A claude export helper"),
    raw(4, "Tab Manager's friend", 20000), raw(5, "It's a Muse AI tool", 99)].map((x) => amoItem(x)!);
  for (const sql of storeItemsSql("firefox", items, "2026-12-21", 2)) d.exec(sql);
  expect(d.query("SELECT count(*) AS n FROM store_items").get()).toEqual({ n: 5 });
  // a second read replaces the rows, and what no read has seen for a week goes
  for (const sql of storeItemsSql("firefox", items.slice(0, 4), "2026-12-29")) d.exec(sql);
  d.exec(staleSql("firefox", "2026-12-22"));
  expect(d.query("SELECT count(*) AS n FROM store_items").get()).toEqual({ n: 4 });
  for (const sql of storeItemsSql("firefox", items, "2026-12-29")) d.exec(sql);

  const terms = [{ term: "claude export", verdict: "WATCH", chrome_users: 30000 }, { term: "tab manager", verdict: "SKIP", chrome_users: 900000 },
    { term: "muse ai", verdict: "GO", chrome_users: 1200 }, { term: "sound stickers", verdict: "GO", chrome_users: 30000 }, { term: "tiny tool", verdict: "SKIP", chrome_users: 10 }, { term: "export for", verdict: "SKIP", chrome_users: 900000 }];
  const matches = d.query(matchSql("firefox", terms.map((t) => t.term))).all() as Match[];
  expect(matches.find((m) => m.term === "claude export")).toEqual({ term: "claude export", n: 2, first: "2026-10-01", slug: "s2", name: "Claude Export to PDF", users: 40 });
  expect(matches.find((m) => m.term === "tab manager")?.users).toBe(20000);
  expect(matches.some((m) => m.term === "sound stickers")).toBe(false);
  d.exec(termStoresSql("firefox", "2026-12-28", terms, []));
  d.exec(termStoresSql("firefox", "2026-12-29", terms, matches));
  d.exec(termStoresSql("firefox", "2026-12-29", terms, matches)); // again: the day's rows are replaced

  const one = await termStores(api, " Claude Export ");
  expect(one).toHaveLength(1);
  expect(one[0]).toMatchObject({ store: "firefox", day: "2026-12-29", n: 2, leader: "Claude Export to PDF", leader_slug: "s2", leader_users: 40, chrome_users: 30000, open: 1 });
  expect(await termStores(api, "never scanned")).toEqual([]);
  const p = await ports(api);
  expect(p.day).toBe("2026-12-29");
  // biggest Chrome leader first; a term with a big extension there, or a small Chrome leader, is not open
  expect(p.rows.map((r) => r.term)).toEqual(["claude export", "sound stickers", "muse ai"]);
  expect(p.rows[1]).toMatchObject({ n: 0, leader: null, leader_users: null });
});

test("the rule and the small things", () => {
  expect(isOpen("firefox", "claude export", 1000, null)).toBe(true);
  expect(isOpen("firefox", "claude export", 1000, 100)).toBe(false);
  expect(isOpen("firefox", "claude export", 999, 0)).toBe(false);
  expect(isOpen("firefox", "claude claude", 29_000_000, 25)).toBe(false);
  for (const t of ["x do", "e gp", "claude claude", "refresh auto refresh", "it for youtube", "exporter for x", "from any shop", "phone as", "redes", "that never"]) expect(wholeTerm(t)).toBe(false);
  for (const t of ["gmail email tracker", "google vids", "exporter for google", "hide ai mode", "antigravity", "wcag 2.2 aa"]) expect(wholeTerm(t)).toBe(true);
  expect(pattern("Claude  Export!")).toBe("% claude export %");
  expect(pattern("…")).toBeNull();
  expect(matchSql("firefox", ["…"])).toContain("WHERE 0");
  expect(storeUrl("firefox", "a b")).toBe("https://addons.mozilla.org/firefox/addon/a%20b/");
  expect(STORES_SCHEMA).toContain("term_stores");
});

test("the new lines read in Chinese", () => {
  expect(zh("Port gaps")).toBe("移植空位");
  expect(zh("3 extensions, the biggest is")).toBe("3 个插件，最大的是");
  expect(zh("with 1,204 users")).toBe("有 1,204 用户");
  expect(zh("read 2026-12-21")).toBe("读取于 2026-12-21");
  expect(zh("12 open, other stores read 2026-12-21")).toBe("12 个空位，其他商店读取于 2026-12-21");
});

test("a term counts in another store the way the Chrome scan counts it: every word in the name, any order, plurals too", () => {
  const { d } = db();
  const items = [raw(1, "Email Tracker for Gmail", 7000), raw(2, "Tables to Sheets", 300), raw(3, "Stable Diffusion", 900)].map((x) => amoItem(x)!);
  for (const sql of storeItemsSql("firefox", items, "2026-12-21")) d.exec(sql);
  const m = d.query(matchSql("firefox", ["gmail email tracker", "table to sheets", "table"])).all() as Match[];
  expect(m.find((x) => x.term === "gmail email tracker")?.users).toBe(7000);
  expect(m.find((x) => x.term === "table to sheets")?.users).toBe(300);
  expect(m.find((x) => x.term === "table")?.n).toBe(1);
  expect(isOpen("firefox", "video downloader m3u8", 1_000_000, 0)).toBe(false);
});

test("the extensions read back page by page give every term the same matches as one query over the table", () => {
  const { d } = db();
  const terms = Array.from({ length: 60 }, (_, i) => `tool number${i}`);
  for (const sql of storeItemsSql("firefox", terms.map((t, i) => amoItem(raw(i + 1, `${t} o'clock`, i))!), "2026-12-22")) d.exec(sql);
  const items: MatchItem[] = [];
  for (let page: MatchItem[], after = ""; ; after = page.at(-1)!.id) {
    page = d.query(itemsPageSql("firefox", after, 25)).all() as MatchItem[];
    items.push(...page);
    if (page.length < 25) break;
  }
  expect(new Set(items.map((x) => x.id)).size).toBe(60);
  const byTerm = (a: Match, b: Match) => a.term.localeCompare(b.term);
  const got = matchTerms("firefox", items, terms); // more terms than one query takes
  expect(got).toHaveLength(60);
  expect(got.sort(byTerm)).toEqual(terms.flatMap((t) => d.query(matchSql("firefox", [t])).all() as Match[]).sort(byTerm));
});
