// The site is public; a copy with VIEW_PASSWORD keeps the old gate. No network.
import { describe, expect, test } from "bun:test";
import { authorized, OPEN_FILE } from "../src/index";

const req = (auth?: string) => new Request("https://x.test/terms", { headers: auth ? { Authorization: auth } : {} });

describe("public site", () => {
  test("without a password every request is let in", () => {
    expect(authorized(req(), {})).toBe(true);
    expect(authorized(req("Basic Zm9vOmJhcg=="), {})).toBe(true);
  });
  test("with a password only Basic (any user) or Bearer carrying it", () => {
    const env = { VIEW_PASSWORD: "s3cret" };
    expect(authorized(req(), env)).toBe(false);
    expect(authorized(req("Bearer nope"), env)).toBe(false);
    expect(authorized(req("Bearer s3cret"), env)).toBe(true);
    expect(authorized(req(`Basic ${btoa("anyone:s3cret")}`), env)).toBe(true);
  });
  test("robots.txt, the manifest and the icons are always served", () => {
    for (const p of ["/robots.txt", "/manifest.webmanifest", "/icons/icon-192.png"]) expect(OPEN_FILE.test(p)).toBe(true);
    expect(OPEN_FILE.test("/data/feed.json")).toBe(false);
  });
});
