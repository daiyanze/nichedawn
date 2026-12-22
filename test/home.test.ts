import { describe, expect, test } from "bun:test";
import worker, { type Env } from "../src/index";
import { HOME, moved } from "../src/home";

const OLD = "https://nichedawn.grant-dai.com";
const to = (url: string, init?: RequestInit) => moved(new Request(url, init))?.headers.get("Location") ?? null;

describe("the old addresses", () => {
  test("send a page to the same page on the new one", () => {
    for (const host of [OLD, "https://nichedawn.ginoalex8964.workers.dev", "https://www.nichedawn.com", "http://nichedawn.grant-dai.com"])
      expect(to(`${host}/app/term?t=pdf%20tool&x=1`)).toBe(`${HOME}/app/term?t=pdf%20tool&x=1`);
    for (const p of ["/", "/feed.xml", "/sitemap.xml", "/robots.txt", "/blog/zh"]) expect(to(OLD + p)).toBe(HOME + p);
    expect(to(`${OLD}//evil.test/a`)).toBe(`${HOME}//evil.test/a`);
    expect(to(`${OLD}/app`, { headers: { "Sec-Fetch-Dest": "document" } })).toBe(`${HOME}/app`);
  });
  test("still answer the data, MCP clients and the files of an open page", () => {
    for (const p of ["/api/me", "/api/check?term=a", "/data/index/days.json", "/mcp"]) expect(to(OLD + p)).toBeNull();
    expect(to(`${OLD}/mcp`, { method: "POST", body: "{}" })).toBeNull();
    expect(to(`${OLD}/chunk-abc.js`, { headers: { "Sec-Fetch-Dest": "script" } })).toBeNull();
  });
  test("no other address is sent anywhere", () => {
    for (const o of [HOME, "http://localhost:8787", "https://copy.example.com"]) expect(to(`${o}/app`)).toBeNull();
  });
  test("the Worker redirects before it answers, robots.txt too", async () => {
    for (const p of ["/robots.txt", "/app"]) {
      const r = await worker.fetch!(new Request(OLD + p) as never, {} as Env, {} as never);
      expect([r.status, r.headers.get("Location")]).toEqual([301, HOME + p]);
    }
  });
});
