// Per-visitor limits on the API paths; no network.
import { describe, expect, test } from "bun:test";
import { limited, limitFor, type Limiter } from "../src/limit";

const req = (ip?: string) => new Request("https://x.test/", { headers: ip ? { "CF-Connecting-IP": ip } : {} });
/** Lets `n` requests per key through. */
const limiter = (n: number): Limiter & { seen: Map<string, number> } => {
  const seen = new Map<string, number>();
  return { seen, async limit({ key }) { seen.set(key, (seen.get(key) ?? 0) + 1); return { success: seen.get(key)! <= n }; } };
};

describe("limits", () => {
  test("the check has its own limit, the other API paths and MCP share one, pages and data have none", () => {
    expect(limitFor("/api/check")).toBe("LIMIT_CHECK");
    expect([limitFor("/api/me"), limitFor("/api/health")]).toEqual(["LIMIT_ME", null]);
    for (const p of ["/api/items", "/api/item", "/api/board", "/mcp"]) expect(limitFor(p)).toBe("LIMIT_API");
    for (const p of ["/", "/terms", "/data/index/days.json", "/feed.xml", "/app.js"]) expect(limitFor(p)).toBeNull();
  });
  test("each visitor is counted alone and gets a 429 with Retry-After when over", async () => {
    const env = { LIMIT_API: limiter(2), LIMIT_CHECK: limiter(1) };
    expect(await limited(req("1.1.1.1"), "/api/items", env)).toBeNull();
    expect(await limited(req("1.1.1.1"), "/api/board", env)).toBeNull();
    const r = await limited(req("1.1.1.1"), "/api/item", env);
    expect(r?.status).toBe(429);
    expect(r?.headers.get("Retry-After")).toBe("60");
    expect(await limited(req("2.2.2.2"), "/api/items", env)).toBeNull();
    expect(await limited(req("1.1.1.1"), "/api/check", env)).toBeNull(); // its own count
    expect((await limited(req("1.1.1.1"), "/api/check", env))?.status).toBe(429);
    expect(await limited(req("1.1.1.1"), "/terms", env)).toBeNull();
  });
  test("one IPv6 connection is one visitor, whichever of its addresses it uses", async () => {
    const env = { LIMIT_API: limiter(2) }, ask = async (ip: string) => (await limited(req(ip), "/api/items", env))?.status ?? 200;
    expect([await ask("2001:db8:1:2::1"), await ask("2001:db8:1:2:aaaa::2"), await ask("2001:db8:1:2::3"), await ask("2001:db8:1:3::1")]).toEqual([200, 200, 429, 200]);
  });
  test("no binding, or a limiter that fails, lets the request through", async () => {
    expect(await limited(req("1.1.1.1"), "/api/items", {})).toBeNull();
    expect(await limited(req(), "/api/items", { LIMIT_API: { limit: async () => { throw new Error("down"); } } })).toBeNull();
  });
});
