// Tracked links, through the Worker: where they lead, what counts as a click, and whose they are.
import { describe, expect, test } from "bun:test";
import { LINKS } from "../src/config";
import { LINK_PLACES, markedStore, TRACKED } from "../src/linkplaces";
import { linkAt, PLACES } from "../src/launch";
import { isPerson } from "../src/links";
import type { LinksPage, MinePage, MyLink } from "../src/me";
import { LIMITS } from "../src/config";
import { site, SITE } from "./help/site";

const A = "a".repeat(32), B = "b".repeat(32), today = new Date().toISOString().slice(0, 10);
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 15_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1";
const person = (ip = "1.1.1.1", more: Record<string, string> = {}) => ({ "User-Agent": CHROME, "Sec-Fetch-Mode": "navigate", "CF-Connecting-IP": ip, "CF-IPCountry": "JP", ...more });

async function start() {
  const kept = new Map<string, Response>();
  (globalThis as { caches?: unknown }).caches = { default: { match: async (k: Request) => kept.get(k.url)?.clone(), put: async (k: Request, r: Response) => { if (k.url.includes("/_internal/go/")) kept.set(k.url, r); } } };
  const s = site(), ann = s.browser();
  await ann.byCode("ann@x.test");
  const own = (item: string, at = 1, email = "ann@x.test") => s.rows("INSERT INTO mine SELECT id, ?, '', 'Tab Sorter', ? FROM user WHERE email = ?", item, String(at), email);
  own(A);
  const make = (item = A) => ann.ask("/api/account/links-make", { body: { item } }), page = (q = "") => ann.json<LinksPage>(`/api/links?item=${A}${q}`);
  const click = async (code: string, headers: Record<string, string> = person(), method = "GET") => { const r = await s.browser().ask(`/go/${code}`, { headers, method }); await s.settle(); return r; };
  const code = async (place = "x") => (await page()).links.find((l) => l.place === place)!.code;
  return { s, ann, own, make, page, click, code };
}

test("a link for every place, made once, and only for an extension on the list", async () => {
  const t = await start();
  expect((await t.page()).links).toEqual([]);
  expect((await t.make()).status).toBe(200);
  const links = (await t.page()).links;
  expect(links.map((l) => l.place).sort()).toEqual(TRACKED.map((p) => p.id).sort());
  for (const l of links) expect(l.code).toMatch(/^[2-9a-hjkmnp-z]{8}$/);
  await t.make();
  expect((await t.page()).links).toEqual(links);
  expect((await t.make(B)).status).toBe(404);
  expect((await t.s.browser().ask(`/api/links?item=${A}`)).status).toBe(401);
  const bob = t.s.browser();
  await bob.byCode("bob@x.test");
  expect((await bob.ask(`/api/links?item=${A}`)).status).toBe(404);
  expect(await bob.json<MyLink[]>("/api/account/links")).toEqual([]);
  expect((await t.ann.json<MyLink[]>("/api/account/links"))).toHaveLength(TRACKED.length);
});

test("a link leads to the store with its mark, whatever is added to it, and no other address leads anywhere", async () => {
  const t = await start();
  await t.make();
  const code = await t.code(), r = await t.click(`${code}?to=https://evil.test&item=${B}`);
  expect([r.status, r.headers.get("Location"), r.headers.get("Cache-Control")]).toEqual([302, `https://chromewebstore.google.com/detail/x/${A}?utm_source=x&utm_medium=launch&utm_campaign=x`, "no-store"]);
  for (const no of ["zzzzzzzz", `${code}/x`, "https://evil.test", `${code.toUpperCase()}A`, ""]) expect((await t.click(no)).status, no).toBe(404);
});

test("clicks are counted by place, day and country, a browser once in some minutes", async () => {
  const t = await start();
  await t.make();
  const x = await t.code(), mail = await t.code("mail");
  await t.click(x); await t.click(x);
  await t.click(x, person("2.2.2.2", { "CF-IPCountry": "XX" }));
  await t.click(mail);
  const p = await t.page();
  expect(p.byDay.sort((a, b) => a.place.localeCompare(b.place))).toEqual([{ day: today, place: "mail", n: 1 }, { day: today, place: "x", n: 2 }]);
  expect(p.countries.filter((c) => c.place === "x").sort((a, b) => a.country.localeCompare(b.country))).toEqual([{ country: "", place: "x", n: 1 }, { country: "JP", place: "x", n: 1 }]);
  expect((await t.ann.json<MinePage>("/api/mine")).list[0].clicks).toBe(3);
  t.s.rows("UPDATE link_clicks SET day = ?", new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10));
  expect([(await t.page()).byDay.length, (await t.page("&days=90")).byDay.length, (await t.page("&days=9999")).days]).toEqual([0, 2, LINKS.ranges[1]]);
  // nothing in the database says who it was
  expect(Object.keys(t.s.rows<object>("SELECT * FROM link_clicks")[0])).toEqual(["code", "day", "country", "n"]);
});

test("programs, previews and pages fetched ahead are sent on and not counted", async () => {
  const t = await start();
  await t.make();
  const x = await t.code(), no: Record<string, string>[] = [
    {}, { "User-Agent": "curl/8.5" }, { "User-Agent": "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)" }, { "User-Agent": "WhatsApp/2.23.20.0" }, { "User-Agent": "facebookexternalhit/1.1" },
    { "User-Agent": CHROME }, person("1.1.1.1", { "Sec-Purpose": "prefetch;prerender" }), person("1.1.1.1", { "Sec-Fetch-Mode": "no-cors" }),
  ];
  for (const h of no) expect((await t.click(x, h)).status).toBe(302);
  expect((await t.click(x, person(), "HEAD")).status).toBe(302);
  expect((await t.page()).byDay).toEqual([]);
  const is = (agent: string, mode?: string) => isPerson(new Request(SITE, { headers: { "User-Agent": agent, ...(mode && { "Sec-Fetch-Mode": mode }) } }));
  expect([is(CHROME, "navigate"), is(IPHONE), is(CHROME.replace("Windows NT 10.0; Win64; x64", "Linux; Android 13; CUBOT P80"), "navigate")]).toEqual([true, true, true]);
});

test("while it is stopped the links still lead to the store and count nothing", async () => {
  const t = await start();
  await t.make();
  const x = await t.code();
  t.s.rows("INSERT INTO settings (key, value, at) VALUES ('rules', ?, 1)", JSON.stringify({ on: true, features: LIMITS.first, off: ["links"] }));
  const real = Date.now;
  Date.now = () => real() + LIMITS.cacheMs + 1;
  try {
    expect((await t.click(x)).status).toBe(302);
    expect(t.s.rows("SELECT * FROM link_clicks")).toEqual([]);
    expect((await t.ann.ask(`/api/links?item=${A}`)).status).toBe(403);
    expect((await t.make()).status).toBe(403);
  } finally { Date.now = real; }
});

test("with the account go the clicks and whose the links were, and the links still lead to the store; a banned account's do not", async () => {
  const t = await start();
  await t.make();
  const x = await t.code();
  await t.click(x);
  t.s.rows("UPDATE user SET banned = 1");
  expect((await t.click(x)).status).toBe(404);
  t.s.rows("UPDATE user SET banned = 0");
  expect((await t.ann.ask("/api/account/delete", { body: {} })).status).toBe(200);
  expect((await t.click(x, person("3.3.3.3"))).status).toBe(302);
  expect([t.s.rows("SELECT * FROM link_clicks"), t.s.rows("SELECT DISTINCT user_id FROM links")]).toEqual([[], [{ user_id: null }]]);
});

describe("the launch helper", () => {
  test("gives the store's own address where a redirect is not welcome, and the tracked link elsewhere", () => {
    const at = (id: string, code: string | null = "abcdefgh") => linkAt({ id }, A, code, SITE);
    expect([at("producthunt"), at("hn", null), at("peerlist"), at("peerlist", null), at("cws"), linkAt({ id: "hn" }, null, null, SITE)]).toEqual([markedStore(A, "producthunt"), markedStore(A, "hn"), `${SITE}/go/abcdefgh`, null, null, null]);
  });
  test("every place it lists has a link, but for the stores", () => {
    expect(PLACES.filter((p) => !LINK_PLACES.some((l) => l.id === p.id)).map((p) => p.id)).toEqual(["cws", "edge", "firefox"]);
    for (const l of LINK_PLACES) { const p = PLACES.find((x) => x.id === l.id); if (p) expect(l.name).toBe(p.name); }
  });
});
