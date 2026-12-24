// What tells staging from the real site (src/mark.ts): on every page there, and never on the real one.
import { describe, expect, test } from "bun:test";
import { mark, markedManifest, unmarked } from "../src/mark";
import { site } from "./help/site";

const STG = { STAGE: "staging" }, at = (path: string, headers = {}) => new Request(`https://x.test${path}`, { headers });
const page = async (f: string) => new Response(await Bun.file(f).text(), { headers: { "Content-Type": "text/html; charset=utf-8", ETag: '"a"' } });
const PAGES = ["web/index.html", "web/landing/index.html", "web/blog/index.html"];

describe("on staging", () => {
  test("every frame gets the corner, the tab's title and the icon", async () => {
    for (const f of PAGES) {
      const r = mark(at("/"), STG, await page(f)), text = await r.text();
      expect(text.match(/<div id="stg"/g)).toHaveLength(1);
      expect(text).toMatch(/<body[^>]*><div id="stg"/);
      expect(text).toContain('href="/icons/favicon.svg?stg"');
      expect(text).not.toMatch(/href="\/icons\/(favicon\.svg|icon-32\.png)"/);
      expect(r.headers.get("ETag")).toBeNull();
    }
    expect(await mark(at("/"), STG, await page("web/index.html")).text()).toContain("<title>[STG] Nichedawn</title>");
  });
  test("a drawing's own title, data and the panel in a frame stay as they are", async () => {
    const svg = "<head><title>A</title></head><body><svg><title>B</title></svg></body>";
    expect(await mark(at("/"), STG, new Response(svg, { headers: { "Content-Type": "text/html" } })).text()).toContain("<svg><title>B</title>");
    const data = Response.json({}), panel = await page("web/index.html");
    expect(mark(at("/api/me"), STG, data)).toBe(data);
    expect(mark(at("/panel/sidepanel.html"), STG, panel)).toBe(panel);
  });
  test("a page is always sent again, data is not", () => {
    const h = { "If-None-Match": '"a"' };
    expect(unmarked(at("/", { ...h, Accept: "text/html,*/*" }), STG).headers.has("If-None-Match")).toBe(false);
    expect(unmarked(at("/data/x.json", { ...h, Accept: "*/*" }), STG).headers.has("If-None-Match")).toBe(true);
  });
  test("the installed app has a name of its own", async () => {
    const m = JSON.parse(markedManifest(await Bun.file("web/manifest.webmanifest").text()));
    expect([m.name, m.short_name, m.start_url, m.icons[0].src]).toEqual(["Nichedawn STG", "Nichedawn STG", "/app", "/icons/icon-192.png?stg"]);
  });
  test("every icon a page or the manifest names has a violet one", async () => {
    const names = [...(await Promise.all([...PAGES, "web/manifest.webmanifest"].map((f) => Bun.file(f).text()))).join("").matchAll(/"\/icons\/((?:icon|favicon|maskable|apple)[\w-]*\.(?:png|svg))"/g)].map((x) => x[1]!);
    expect(names.length).toBeGreaterThan(5);
    for (const n of new Set(names)) expect([n, await Bun.file(`web/icons-staging/${n}`).exists()]).toEqual([n, true]);
  });
});

describe("on the real site", () => {
  test("nothing is touched", async () => {
    for (const env of [{}, { STAGE: "" }, { STAGE: "production" }]) {
      const r = await page("web/index.html"), q = at("/", { "If-None-Match": '"a"', Accept: "text/html" });
      expect(mark(q, env, r)).toBe(r);
      expect(unmarked(q, env)).toBe(q);
    }
    for (const p of ["/", "/app", "/app/login", "/blog", "/nothing-here"]) expect(await (await site().browser().ask(p, { headers: { Accept: "text/html" } })).text()).not.toMatch(/id="stg"|\[STG\]/);
  });
  test("its configuration and its deploy do not say staging", async () => {
    expect(((await import("../wrangler.jsonc")).default as { vars: object }).vars).not.toHaveProperty("STAGE");
    expect(await Bun.file(".github/workflows/deploy.yml").text()).not.toContain("SITE_ENV");
    for (const f of [...PAGES, "web/manifest.webmanifest", "web/app.css"]) expect(await Bun.file(f).text()).not.toMatch(/STG|id="stg"/);
  });
});
