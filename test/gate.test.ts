// Who may read what: the list of open addresses, and that everything else is closed. No network.
import { describe, expect, test } from "bun:test";
import { needs, refusal } from "../src/gate";

describe("the gate", () => {
  test("open to everyone: the landing page, the shell, the guide, the blog, code, icons and what search engines read", () => {
    for (const p of ["/", "/app", "/app/terms", "/app/term", "/app/item", "/app/login", "/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/app.js", "/app.css", "/landing.css", "/landing.js",
      "/chunk-a1b2c3.js", "/inter.woff2", "/icons/icon-192.png", `/icon/${"a".repeat(32)}`, "/docs/en/01-start.md", "/panel/sidepanel.html", "/panel/panel.js", "/agent.md",
      "/blog", "/manual", "/manual/zh/verdict", "/record", "/record/zh", "/weekly", "/weekly/2026-12-20", "/report", "/report/zh", "/report/2026-12-20", "/report/2026", "/report/zh/2026", "/llms.txt", "/zh", "/blog/zh", "/blog/feed.xml", "/blog/a-post.md", "/blog.css", "/blog.js", "/legal/terms", "/legal/commerce", "/pricing", "/pricing/zh", "/api/stripe", "/legal/zh/privacy", "/status", "/api/health", "/api/live", "/api/me", "/api/auth/sign-in/social", "/app/removal", "/api/request", "/api/request/confirm", "/app/mail-off", "/app/wins", "/app/launch", "/app/wins/new", "/api/wins", "/api/mail-off", "/app/sponsor", "/app/sponsor/apply", "/api/sponsor", "/api/sponsor/form", "/api/sponsor/seen", "/api/sponsor/github", "/api/sponsor/github.svg", `/api/sponsor/logo/${"a".repeat(64)}`]) expect([p, needs(p)]).toEqual([p, "open"]);
  });
  test("the data, the API and MCP need a login; the feeds take a key too; the account and the admin pages take no token", () => {
    for (const p of ["/data/index/terms.json", "/data/index/days.json", "/data/today.json", "/api/check", "/api/items", "/api/board", "/mcp"]) expect([p, needs(p)]).toEqual([p, "login"]);
    for (const p of ["/feed.xml", "/follow.xml"]) expect(needs(p)).toBe("feed");
    for (const p of ["/api/account", "/api/account/token", "/api/account/pro", "/api/account/wins", "/api/account/win-send", "/api/account/pro-buy", "/api/sponsor/mine", "/api/sponsor/apply", "/api/sponsor/refund"]) expect(needs(p)).toBe("account");
    for (const p of ["/api/admin/users", "/api/admin/pro", "/api/admin/sponsors", "/api/admin/sponsor-prices"]) expect(needs(p)).toBe("admin");
  });
  test("an address nobody listed is closed, and so is a listed one written another way", () => {
    for (const p of ["/api/new-thing", "/anything", "/terms.csv", "/%64ata/index/terms.json", "/app/..%2fdata/index/terms.json", "/icons/..%2f..%2fdata/today.json", "//data/today.json", "/docs//data", "/app\\data",
      "/appdata", "/api/meow", "/pricing/en.txt", "/api/stripe/x", "/api/requests", "/api/request/other", "/api/accounts", "/api/admin"]) expect([p, needs(p)]).toEqual([p, "login"]);
  });
  test("a refusal says what to do: log in, make a token, or copy the feed address", async () => {
    const data = refusal("login", "/data/today.json", "https://x.test", false);
    expect(data.status).toBe(401);
    expect(data.headers.get("Cache-Control")).toBe("no-store");
    expect(await data.json()).toMatchObject({ login: true });
    const mcp = refusal("login", "/mcp", "https://x.test", false);
    expect(mcp.headers.get("WWW-Authenticate")).toContain("Bearer");
    expect(JSON.stringify(await mcp.json())).toContain("https://x.test/app/account");
    expect(await refusal("feed", "/feed.xml", "https://x.test", false).text()).toContain("/app/account");
    expect(refusal("login", "/nothing", "https://x.test", false).status).toBe(404);
    expect(refusal("admin", "/api/admin/users", "https://x.test", true).status).toBe(403);
  });
});
