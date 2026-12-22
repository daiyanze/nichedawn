import { afterEach, expect, spyOn, test } from "bun:test";
import type { AdminVisits } from "../src/me";
import { visits } from "../src/visits";
import { site } from "./help/site";

const NOW = Date.parse("2026-12-22T08:30:00Z"), ENV = { ANALYTICS_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "acc" }, real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
const row = (by: string, name: string | null, count: number, visits: number) => ({ count, sum: { visits }, dimensions: { [by]: name } });
let asked: { headers: Headers; body: { query: string; variables: { a: string; f: { AND: object[] } } } };
const answer = (body: unknown, status = 200) => { globalThis.fetch = (async (_: string, init: RequestInit) => { asked = { headers: new Headers(init.headers), body: JSON.parse(String(init.body)) }; return Response.json(body, { status }); }) as unknown as typeof fetch; };
const FULL = { data: { viewer: { accounts: [{
  hours: [row("datetimeHour", "2026-12-21T09:00:00Z", 4, 2), row("datetimeHour", "2026-12-22T08:00:00Z", 6, 3), row("datetimeHour", "2026-12-20T08:00:00Z", 90, 90)],
  pages: [row("requestPath", "/app", 7, 2)], sources: [row("refererHost", "", 5, 4), row("refererHost", "nichedawn.com", 5, 0)], countries: [row("countryName", "JP", 10, 5)],
}] } }, errors: null };

test("visits by the hour, and the lists; the site is not a source of its own", async () => {
  answer(FULL);
  const v = await visits(ENV, "24h", NOW);
  expect([v.state, v.visits, v.views, v.points.length, v.points[0], v.points[23]]).toEqual(["ok", 5, 10, 24, 2, 3]);
  expect([v.pages, v.sources, v.countries]).toEqual([[{ name: "/app", n: 7 }], [{ name: "", n: 4 }], [{ name: "JP", n: 5 }]]);
  expect(asked.headers.get("Authorization")).toBe("Bearer t");
  expect(asked.body.variables).toEqual({ a: "acc", f: { AND: [{ bot: 0 }, { requestHost: "nichedawn.com" }, { datetime_geq: "2026-12-21T09:00:00Z" }, { datetime_leq: "2026-12-22T08:30:00Z" }] } });
});
test("a refused key, an error in a 200 or no answer say so, with no numbers", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  for (const go of [() => answer({ errors: [{ message: "not authorized" }] }, 403), () => answer({ data: null, errors: [{ message: "x" }] }), () => answer({ data: { viewer: { accounts: [] } } }), () => { globalThis.fetch = (async () => { throw new Error("down"); }) as unknown as typeof fetch; }]) {
    go();
    const v = await visits(ENV, "7d", NOW);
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
