// The public summary of a term and an extension page, and the sitemap. No network.
import { internal } from "../src/features";
import { Database } from "bun:sqlite";
import { beforeEach, describe, expect, test } from "bun:test";
import { ITEMS_SCHEMA } from "../src/backfill";
import type { Brief } from "../src/brief";
import { INDEX } from "../src/config";
import worker, { type Env } from "../src/index";
import type { Db, ItemRow } from "../src/items";
import { limitFor } from "../src/limit";
import { itemListed, itemSummary, ORIGIN, sitemap, termSummary, withSummary } from "../src/summary";
import { bySwitch } from "../src/switches";
import { zh } from "../web/shell/zh";

const O = "https://x.test", ID = "a".repeat(32), DAY = "2026-12-22";
const shell = await Bun.file("web/index.html").text();
const brief = (over: Partial<Brief> = {}): Brief => ({
  term: "pdf <b> tool", verdict: "WATCH", score: 40, reasons: "r", host: null, category: "productivity/tools", matched: 7, entrants: 3, wave_days: 5, days_left: 9,
  rivals: [{ id: ID, name: "Secret Rival", users: 420, age: 5, rating: 4, ratings: 9, updated_days: 2, site: null, publisher: "Secret Publisher", publisher_id: "u1" }],
  weak: ["secret weakness"], hints: ["secrethint"], flags: ["secret flag"], gap: null, pace: 84, big: 0, entrant_users: 500, follower_pace: 3, ...over,
});
const item: ItemRow = { id: ID, name: "Tabs $& \"Co\" <i>", users: 12345, rating: 4.56, ratings: 78, category: "productivity/tools", created: "2026-01-02", updated: "2026-11-03", site: "x.example", publisher: "u1", summary: "Tidy & quick", read: DAY };

/** The words on the page that the language switch has to know: everything but names and figures. */
const words = (body: string) => [...body.replace(/<(\w+)[^>]*translate="no"[^>]*>[\s\S]*?<\/\1>/g, "").matchAll(/>([^<]+)</g)].map((m) => m[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim()).filter((t) => /[A-Za-z]/.test(t));

describe("summary", () => {
  test("a term: the call and key figures, nothing about the rivals", () => {
    const s = termSummary(brief(), DAY), page = withSummary(shell, s, O);
    expect(page).toContain("<title>pdf &lt;b&gt; tool: Chrome extension keyword, demand and competition | Nichedawn</title>");
    expect(page).toContain(`<link rel="canonical" href="${O}/app/term?t=pdf%20%3Cb%3E%20tool">`);
    for (const t of ["Watch", "+84 users a day", "biggest has 420 users", "40 days left", "7 extensions have the term in their name"]) expect(s.body).toContain(t);
    expect(page).not.toContain("noindex");
    expect(page).not.toContain('class="skel"');
    expect(page).not.toMatch(/secret/i);
  });
  test("an extension: names are escaped, a $ in one stays as it is, the readings are left out", () => {
    const page = withSummary(shell, itemSummary({ item, latest: { day: DAY, users: 12345 }, gone: null }), O);
    expect(page).toContain('Tabs $&amp; &quot;Co&quot; &lt;i&gt;</span>');
    expect(page).toContain("12,345");
    expect(page).toContain("rating from 78");
    expect(page).not.toContain("<i>\"");
    expect(page).not.toContain("noindex");
  });
  test("small, missing or empty pages are kept out of search engines", () => {
    const at = (users: number, gone: string | null = null) => itemSummary({ item, latest: { day: DAY, users }, gone }).index;
    expect([at(INDEX.users), at(INDEX.users - 1), at(INDEX.users, DAY)]).toEqual([true, false, false]);
    expect(termSummary(brief({ matched: 0, entrants: 0, rivals: [] }), DAY).index).toBe(false);
    expect(withSummary(shell, null, O)).toContain("noindex");
  });
  test("every phrase has its Chinese", () => {
    const bodies = [termSummary(brief(), DAY), termSummary(brief({ matched: 1, entrants: 0, rivals: [], verdict: "SKIP" }), DAY), termSummary(brief({ verdict: "GO", big: 1 }), DAY), termSummary(brief({ verdict: "SKIP", wave_days: 60, days_left: 0, big: 2 }), DAY),
      itemSummary({ item, latest: { day: DAY, users: 5 }, gone: DAY }), itemSummary({ item: { ...item, rating: null, ratings: null }, latest: null, gone: null })].map((s) => s.body);
    // "From the scan of <a>…</a>" is known as a whole
    const missing = bodies.flatMap(words).filter((t) => t !== "From the scan of" && zh(t) === null);
    expect(missing).toEqual([]);
  });
  test("a term in Chinese: an address, a head and words of its own", () => {
    const s = termSummary(brief(), DAY, "zh"), page = withSummary(shell, s, O), at = `${O}/app/term?t=pdf%20%3Cb%3E%20tool`;
    expect(page).toContain('<html lang="zh-CN" class="i18n" data-lang="zh">');
    expect(page).toContain("<title>pdf &lt;b&gt; tool：Chrome 插件关键词的需求和竞争 | Nichedawn</title>");
    expect(page).toContain(`<link rel="canonical" href="${at}&amp;lang=zh">`);
    for (const p of [page, withSummary(shell, termSummary(brief(), DAY), O)]) {
      expect(p).toContain(`hreflang="en" href="${at}">`);
      expect(p).toContain(`hreflang="zh-CN" href="${at}&amp;lang=zh">`);
    }
    // nothing but the term, names and units stays in English
    expect(s.body.replaceAll("pdf &lt;b&gt; tool", "").replace(/<[^>]+>/g, "").replace(/Chrome|Nichedawn/g, "")).not.toMatch(/[A-Za-z]/);
    expect(s.body).toContain('href="/manual/zh/verdict"');
    expect(page).toContain("今日");
  });
  test("no questions and answers where no extension has the term", () => expect(termSummary(brief({ matched: 0, entrants: 0, rivals: [] }), DAY).body).not.toContain("faq"));
  test("the sitemap holds full addresses, escaped", () => {
    const m = sitemap([{ term: "a & b", day: DAY }], [ID]);
    expect(m).toContain(`<loc>${ORIGIN}/app/term?t=a%20%26%20b</loc><lastmod>${DAY}</lastmod>`);
    expect(m).toContain(`<loc>${ORIGIN}/app/term?t=a%20%26%20b&amp;lang=zh</loc>`);
    expect(m).toContain(`<loc>${ORIGIN}/app/item?id=${ID}</loc>`);
    expect([itemListed({ users: INDEX.listed }), itemListed({ users: INDEX.listed - 1 })]).toEqual([true, false]);
  });
});

describe("the Worker", () => {
  const files: Record<string, unknown> = { "/data/index/terms.json": { "pdf tool": { [DAY]: [3, 500, 420, 0, "W", 40] }, old: { "2026-12-01": [0, 0, 0, 0, "S", 0] } }, [`/data/runs/${DAY}/briefs.json`]: { "pdf tool": brief({ term: "pdf tool" }) } };
  const ASSETS = { async fetch(r: Request) {
    const p = new URL(r.url).pathname;
    if (p === "/robots.txt") return new Response("User-agent: *\nAllow: /\n");
    if (p === "/data/sitemap.xml") return new Response(sitemap([], [ID]), { headers: { "Content-Type": "application/xml" } });
    return files[p] ? Response.json(files[p]) : new Response(shell, { headers: { "Content-Type": "text/html" } });
  } } as unknown as Fetcher;
  const sql = new Database(":memory:");
  sql.exec(ITEMS_SCHEMA);
  sql.query("INSERT INTO items (id, name, users, rating, ratings, category, created, updated, read) VALUES (?,?,?,?,?,?,?,?,?)").run(ID, "Tabs", 2000, 4.5, 10, "productivity/tools", "2026-01-02", "2026-11-03", "2026-12-20");
  sql.query("INSERT INTO users (id, day, users) VALUES (?,?,?)").run(ID, DAY, 3000);
  const DB: Db = { prepare: (q) => ({ bind: (...v) => ({ all: async <T>() => ({ results: sql.query(q).all(...(v as string[])) as T[] }) }) }) };
  let kept: Map<string, Response>;
  beforeEach(() => {
    kept = new Map();
    (globalThis as { caches?: unknown }).caches = { default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, v: Response) => { kept.set(r.url, v); } } };
  });
  const get = async (path: string, env: Partial<Env> = {}) => {
    const wait: Promise<unknown>[] = [];
    const res = await worker.fetch!(new Request(O + path) as never, { ASSETS, DB, ...env } as Env, { waitUntil: (p: Promise<unknown>) => wait.push(p), passThroughOnException() {} } as never);
    await Promise.all(wait);
    return res;
  };

  test("a term's brief, history and readings come one term at a time", async () => {
    files["/data/index/history.json"] = { "pdf tool": { [DAY]: ["New", 40] }, other: { [DAY]: ["Taken", 1] } };
    const fate = { few: 2, some: 1, many: 0, gone: 0, old: 1, oldFew: 1, oldSome: 0 }, store = { few: 9, some: 2, many: 1, old: 10, oldFew: 7, oldSome: 2 };
    files["/data/index/fates.json"] = { store, terms: { "pdf tool": fate, other: fate } };
    const at = async (p: string) => (await worker.fetch!(new Request(O + p) as never, { ASSETS, DB } as unknown as Env, { waitUntil() {}, passThroughOnException() {} } as never)) as Response;
    const one = await at("/api/term?t=PDF%20tool");
    expect([one.status, one.headers.get("X-Rows")]).toEqual([200, null]);
    expect(await one.json()).toEqual({ day: DAY, brief: JSON.parse(JSON.stringify(brief({ term: "pdf tool" }))), history: { [DAY]: ["New", 40] }, days: { [DAY]: [3, 500, 420, 0, "W", 40] }, row: null, fate, store, few: null } as never);
    for (const t of ["nothing", "constructor"]) expect(await (await at(`/api/term?t=${t}`)).json()).toEqual({ day: null, brief: null, history: {}, days: {}, row: null, fate: null, store, few: null } as never);
    expect((await at("/api/term")).status).toBe(400);
    for (const p of ["/data/index/history.json", "/data/index/fates.json", `/data/runs/${DAY}/briefs.json`]) expect([p, internal(p)]).toEqual([p, true]);
  });
  test("writes the summary, and answers the second visitor from the cache", async () => {
    for (let i = 0; i < 2; i++) expect(await (await get("/app/term?t=PDF%20tool")).text()).toContain("<title>pdf tool: Chrome extension keyword, demand and competition | Nichedawn</title>");
    expect(kept.size).toBe(1);
    expect(await (await get("/app/term?t=pdf%20tool&lang=zh")).text()).toContain('data-lang="zh"');
    expect(kept.size).toBe(2);
    const page = await (await get(`/app/item?id=${ID}`)).text();
    expect(page).toContain("3,000");
    expect(page).toContain(`users on ${DAY}`);
  });
  test("an unknown term or extension is the plain shell, not indexed and not kept", async () => {
    for (const p of ["/app/term?t=nobody", "/app/term?t=old", "/app/term?t=constructor", "/app/term", `/app/item?id=${"b".repeat(32)}`, "/app/item?id=x"]) {
      const page = await (await get(p)).text();
      expect(page).toContain("noindex");
      expect(page).toContain('class="skel"');
    }
    expect(kept.size).toBe(0);
  });
  test("a database that fails leaves the shell as it is, without noindex", async () => {
    const page = await (await get(`/app/item?id=${ID}`, { DB: { prepare() { throw new Error("down"); } } })).text();
    expect(page).toBe(bySwitch(shell, []));
  });
  test("the pages have their own limit", async () => {
    expect(["/app/term", "/app/item", "/app/items", "/app/terms"].map(limitFor)).toEqual(["LIMIT_PAGE", "LIMIT_PAGE", null, null]);
    expect((await get("/app/term?t=pdf", { LIMIT_PAGE: { limit: async () => ({ success: false }) } })).status).toBe(429);
  });
  test("robots.txt names the sitemap; a private copy does not", async () => {
    expect(await (await get("/robots.txt")).text()).toContain(`Sitemap: ${O}/sitemap.xml`);
    expect(await (await get("/robots.txt", { VIEW_PASSWORD: "s" })).text()).not.toContain("Sitemap");
    const map = await (await get("/sitemap.xml")).text();
    expect(map).toContain(`<loc>${O}/app/item?id=${ID}</loc>`);
    expect(map).not.toContain(ORIGIN);
  });
});
