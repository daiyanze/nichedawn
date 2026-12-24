// An address that names nothing: a 404 everywhere, the page that says so for a person, and the same for the admin pages. No network.
import { describe, expect, test } from "bun:test";
import { patterns } from "../lean/fsroutes";
import worker, { type Env } from "../src/index";
import { isAppPage, lostFiles } from "../src/lost";

const built = lostFiles(await Bun.file("web/blog/index.html").text(), await Bun.file("web/landing/index.html").text());
const pages = await patterns("web/pages");
// as the build does (scripts/build.ts)
(globalThis as { __PAGES__?: string[] }).__PAGES__ = pages;

const ASSETS = { fetch: async (r: Request) => {
  const f = built[new URL(r.url).pathname.replace("/lost/", "")];
  return f ? new Response(f, { headers: { "Content-Type": "text/plain" } }) : new Response("<app>", { headers: { "Content-Type": "text/html", ETag: '"shell"' } });
} };
const get = async (path: string, accept = "text/html,*/*") => {
  const r = await worker.fetch!(new Request("https://x.test" + path, { headers: { Accept: accept } }) as never, { ASSETS } as unknown as Env, {} as never);
  return { status: r.status, body: await r.text(), headers: Object.fromEntries(r.headers) };
};

describe("outside the app", () => {
  test("a person gets the page, in Chinese below a Chinese address, with status 404", async () => {
    for (const p of ["/nope", "/blog/nope", "/manual/nope", "/report/2020-01-05", "/report/1999", "/nope.php", "/icons/nope.png", "/a/b/c"]) {
      const r = await get(p);
      expect([p, r.status, r.body.includes("This page does not exist")]).toEqual([p, 404, true]);
    }
    expect((await get("/blog/zh/nope")).body).toContain("这个页面不存在");
  });
  test("a script gets two words, and data stays data", async () => {
    expect(await get("/nope", "*/*")).toMatchObject({ status: 404, body: "Not found" });
    expect(await get("/data/nope.json")).toMatchObject({ status: 404, body: JSON.stringify({ error: "Not found" }) });
  });
  test("the page is whole, and gives no address as its own", () => {
    for (const text of Object.values(built)) {
      expect(text).not.toMatch(/\{\{|canonical|og:url|hreflang="/);
      expect(text).toContain('content="noindex"');
    }
  });
});

describe("in the app", () => {
  test("every page file but the admin ones is a page", () => {
    for (const p of pages) expect([p, isAppPage(`/app${p.replace(/:\w+/g, "x")}`, pages)]).toEqual([p, !/^\/admin/.test(p)]);
    for (const p of ["/app", "/app/", "/app/terms/", "/app/trends"]) expect([p, isAppPage(p, pages)]).toEqual([p, true]);
    for (const p of ["/app/nope", "/app/terms/x", "/app/day"]) expect([p, isAppPage(p, pages)]).toEqual([p, false]);
  });
  test("no page: the shell with status 404; the admin pages answer in just the same way", async () => {
    const nothing = await get("/app/nope");
    expect(nothing).toMatchObject({ status: 404, body: "<app>" });
    expect(nothing.headers.etag).toBeUndefined();
    for (const p of ["/app/admin", "/app/admin/users", "/app/admin/nope"]) expect(await get(p)).toEqual(nothing);
    expect((await get("/app/terms")).status).toBe(200);
  });
});
