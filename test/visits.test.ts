import { afterEach, expect, spyOn, test } from "bun:test";
import type { AdminVisits } from "../src/me";
import { filterOf, visits } from "../src/visits";
import { site } from "./help/site";

const NOW = Date.parse("2026-12-22T08:30:00Z"), ENV = { ANALYTICS_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "acc" }, real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
const row = (by: string, name: string | null, count: number, visits: number) => ({ count, sum: { visits }, dimensions: { [by]: name } });
let asked: { headers: Headers; body: { query: string; variables: { a: string } & Record<"f" | "was" | "now", { AND: object[] }> } };
const answer = (body: unknown, status = 200) => { globalThis.fetch = (async (_: string, init: RequestInit) => { asked = { headers: new Headers(init.headers), body: JSON.parse(String(init.body)) }; return Response.json(body, { status }); }) as unknown as typeof fetch; };
const one = (count: number, visits: number, dimensions = {}) => ({ count, sum: { visits }, dimensions });
const FULL = { data: { viewer: { accounts: [{
  hours: [row("datetimeHour", "2026-12-21T09:00:00Z", 4, 2), row("datetimeHour", "2026-12-22T08:00:00Z", 6, 3), row("datetimeHour", "2026-12-20T08:00:00Z", 90, 90)],
  was: [one(20, 8)], online: [one(3, 0, { countryName: "JP", deviceType: "mobile" }), one(1, 1, { countryName: "JP", deviceType: "desktop" })],
  pages: [row("requestPath", "/app", 7, 2)], entries: [row("requestPath", "/", 3, 3), row("requestPath", "/app", 7, 2), row("requestPath", "/app/week", 1, 0)],
  sources: [row("refererHost", "", 5, 4), row("refererHost", "nichedawn.com", 5, 0)], countries: [row("countryName", "JP", 10, 5)],
  devices: [row("deviceType", "mobile", 6, 3)], browsers: [row("userAgentBrowser", null, 6, 3)], systems: [row("userAgentOS", "iOS", 6, 3)],
}] } }, errors: null };

test("visits and views by the hour, the period before, and the lists; the site is not a source of its own", async () => {
  answer(FULL);
  const v = await visits(ENV, "24h", {}, NOW);
  expect([v.state, v.visits, v.views, v.points.length, v.points[0], v.points[23], v.seen[23], v.was, v.online]).toEqual(["ok", 5, 10, 24, 2, 3, 6, { visits: 8, views: 20 }, 2]);
  expect([v.pages, v.entries, v.sources, v.countries]).toEqual([[{ name: "/app", n: 7 }], [{ name: "/", n: 3 }, { name: "/app", n: 2 }], [{ name: "direct", n: 4 }], [{ name: "JP", n: 5 }]]);
  expect([v.devices, v.browsers, v.systems]).toEqual([[{ name: "mobile", n: 3 }], [{ name: "", n: 3 }], [{ name: "iOS", n: 3 }]]);
  expect(asked.headers.get("Authorization")).toBe("Bearer t");
  const site = [{ bot: 0 }, { requestHost: "nichedawn.com" }];
  expect(asked.body.variables).toEqual({
    a: "acc", f: { AND: [...site, { datetime_geq: "2026-12-21T09:00:00Z" }, { datetime_leq: "2026-12-22T08:30:00Z" }] },
    was: { AND: [...site, { datetime_geq: "2026-12-20T09:30:00Z" }, { datetime_lt: "2026-12-21T09:00:00Z" }] },
    now: { AND: [...site, { datetime_geq: "2026-12-22T08:25:00Z" }, { datetime_leq: "2026-12-22T08:30:00Z" }] },
  });
});
test("filters narrow every number, by name only, and never reach the text of the query", async () => {
  answer(FULL);
  await visits(ENV, "24h", {}, NOW);
  const plain = asked.body.query, by = filterOf(new URLSearchParams({ range: "24h", source: "direct", country: "JP", page: '/") { x }', bot: "1", browser: "" }));
  expect(by).toEqual({ page: '/") { x }', source: "direct", country: "JP" });
  await visits(ENV, "24h", by, NOW);
  expect(asked.body.query).toBe(plain);
  for (const f of [asked.body.variables.f, asked.body.variables.was, asked.body.variables.now]) expect(f.AND.slice(-3)).toEqual([{ requestPath: '/") { x }' }, { refererHost: "" }, { countryName: "JP" }]);
});
test("a refused key, an error in a 200 or no answer say so, with no numbers", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  for (const go of [() => answer({ errors: [{ message: "not authorized" }] }, 403), () => answer({ data: null, errors: [{ message: "x" }] }), () => answer({ data: { viewer: { accounts: [] } } }), () => { globalThis.fetch = (async () => { throw new Error("down"); }) as unknown as typeof fetch; }]) {
    go();
    const v = await visits(ENV, "7d", {}, NOW);
    expect([v.state, v.visits, v.points.length]).toEqual(["failed", 0, 28]);
  }
  quiet.mockRestore();
});
test("without a key nothing is asked, and only an administrator may look", async () => {
  const s = site(), boss = s.browser(), ann = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  expect((await boss.json<AdminVisits>("/api/admin/visits")).state).toBe("off");
  expect((await ann.ask("/api/admin/visits")).ok).toBe(false);
});
