import { describe, expect, test } from "bun:test";
import type { AdminUsage } from "../src/me";
import { FEATURES } from "../src/features";
import { featureOf, usage } from "../src/usage";
import { site } from "./help/site";

const book = () => { const points: string[][] = []; return { points, USAGE: { writeDataPoint: (p?: AnalyticsEngineDataPoint) => { points.push(p!.blobs as string[]); } } }; };
const sql = (data: object[], seen: AnalyticsSQLQuery[] = []) => ({ query: async (q: AnalyticsSQLQuery) => { seen.push(q); return { data, rows: data.length, statistics: { elapsed_ms: 1, rows_read: 1, bytes_read: 1 } }; } }) as unknown as AnalyticsSQLBinding;

describe("counting", () => {
  test("a use is written by its name only; pages, failures and robots are not uses", async () => {
    const { points, USAGE } = book(), s = site({ LOGIN: "off", USAGE }), b = s.browser();
    await b.ask("/feed.xml");
    await b.ask("/app/term?t=secret");
    await b.ask("/api/items?q=secret"); // no database here: a 503
    await b.ask("/feed.xml", { headers: { "User-Agent": "Googlebot/2.1" } });
    expect(points).toEqual([["feed", ""]]);
  });
  test("a data file counts when a person opens it, not when a page reads it; one that no page reads always does", async () => {
    const { points, USAGE } = book(), b = site({ LOGIN: "off", USAGE }).browser();
    for (const f of ["index/payoff.json", "index/terms.json"]) for (const mode of ["cors", "navigate"]) await b.ask(`/data/${f}`, { headers: { "Sec-Fetch-Mode": mode } });
    expect(points).toEqual([["download", ""], ["download", ""], ["download", ""]]);
  });
  test("an MCP call counts by its tool; asking for the list does not", async () => {
    const { points, USAGE } = book(), b = site({ LOGIN: "off", USAGE }).browser();
    const rpc = (method: string, params = {}) => b.ask("/mcp", { body: { jsonrpc: "2.0", id: 1, method, params } });
    await rpc("tools/list");
    await rpc("tools/call", { name: "list_days", arguments: {} });
    await rpc("tools/call", { name: "nothing" });
    expect(points).toEqual([["mcp", "list_days"]]);
  });
  test("a write that fails, or no dataset, breaks nothing", async () => {
    for (const USAGE of [undefined, { writeDataPoint() { throw new Error("no"); } }]) expect((await site({ LOGIN: "off", USAGE }).browser().ask("/feed.xml")).status).toBe(200);
  });
  test("a name from Object's own is no feature", () => expect(featureOf(new Request("https://x.test/constructor"), new URL("x:constructor"))).toBeNull());
});

describe("reading it back", () => {
  test("each site reads the dataset its own configuration writes to", async () => {
    for (const [file, STAGE] of [["wrangler.jsonc", undefined], ["staging.jsonc", "staging"]] as const) {
      const seen: AnalyticsSQLQuery[] = [], c = (await import(`../${file}`)).default as { analytics_engine_datasets: { dataset: string }[] };
      await usage({ USAGE_SQL: sql([], seen), STAGE }, "24h");
      expect(seen[0]!.query).toContain(`analyticsEngine.${c.analytics_engine_datasets[0]!.dataset} WHERE`);
    }
  });
  const NOW = Date.parse("2026-12-22T08:30:00Z"), hour = (ago: number) => Math.floor(NOW / 3600_000 - ago) * 3600;
  test("by feature and tool, the most used first; unknown names and other hours are left out", async () => {
    const seen: AnalyticsSQLQuery[] = [];
    const u = await usage({ USAGE_SQL: sql([
      { hour: hour(0), feature: "check", tool: "", n: "3" }, { hour: hour(23), feature: "check", tool: "", n: 2 }, { hour: hour(30), feature: "check", tool: "", n: 50 },
      { hour: hour(1), feature: "mcp", tool: "get_day", n: 4 }, { hour: hour(1), feature: "mcp", tool: "check_term", n: 5 }, { hour: hour(1), feature: "old", tool: "", n: 9 },
    ], seen) }, "24h", NOW);
    expect(seen[0].params).toEqual({ start: "2026-12-21T09:00:00.000Z" });
    expect(u.features.slice(0, 2).map((f) => [f.id, f.n])).toEqual([["mcp", 9], ["check", 5]]);
    expect(u.features).toHaveLength(FEATURES.length);
    const check = u.features.find((f) => f.id === "check")!;
    expect([check.points.length, check.points[0], check.points[23]]).toEqual([24, 2, 3]);
    expect(u.tools).toEqual([{ name: "check_term", n: 5 }, { name: "get_day", n: 4 }]);
  });
  test("a week and a month have their own steps", async () => {
    for (const [range, points] of [["7d", 28], ["30d", 30]] as const) {
      const u = await usage({ USAGE_SQL: sql([{ hour: hour(0), feature: "check", tool: "", n: 1 }]) }, range, NOW);
      expect([u.features[0].points.length, u.features[0].points.at(-1)]).toEqual([points, 1]);
    }
  });
  test("when Cloudflare does not answer the page still opens, for administrators only", async () => {
    const s = site({ USAGE_SQL: { query: async () => { throw new Error("no such dataset"); } } as unknown as AnalyticsSQLBinding }), boss = s.browser(), ann = s.browser();
    await boss.byCode("boss@x.test");
    await ann.byCode("ann@x.test");
    expect((await boss.json<AdminUsage>("/api/admin/usage")).ready).toBe(false);
    expect((await ann.ask("/api/admin/usage")).status).toBe(403);
  });
});
