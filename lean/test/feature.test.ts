import { expect, test } from "bun:test";
import { ChunkError, combine, defineFeature, lazy } from "../feature";

const ctx = { params: {}, query: new URLSearchParams(), path: "/", signal: new AbortController().signal };

test("lazy downloads once, on preload or first use, and tries again after a failure", async () => {
  let loads = 0, fail = true;
  const seen: string[] = [];
  const page = lazy(async () => {
    loads++;
    if (fail) throw new TypeError("Failed to fetch dynamically imported module");
    return { thePage: (c: typeof ctx) => void seen.push(c.path) };
  }, "thePage");
  await expect(page(ctx)).rejects.toBeInstanceOf(ChunkError);
  fail = false;
  await page.preload();
  await page(ctx);
  await page(ctx);
  expect(loads).toBe(2);
  expect(seen).toEqual(["/", "/"]);
});

test("combine puts features together and refuses a route or key claimed twice", () => {
  const a = defineFeature({ name: "A", routes: [["/a", () => {}]], go: { a: () => {} }, prefetch: (u) => (u.pathname === "/a" ? ["/data/a.json"] : undefined), palette: () => [{ group: "A", label: "Open A", run: () => {} }] });
  const b = defineFeature({ name: "B", routes: [["/b", { page: () => {}, loading: () => "…" }]], prefetch: (u) => (u.pathname === "/b" ? ["/data/b.json"] : undefined) });
  const all = combine([a, b]);
  expect(all.routes.map((r) => r[0])).toEqual(["/a", "/b"]);
  expect(Object.keys(all.go)).toEqual(["a"]);
  expect(all.prefetch(new URL("https://x.test/b"))).toEqual(["/data/b.json"]);
  expect(all.palette("").map((i) => i.label)).toEqual(["Open A"]);
  expect(() => combine([a, { name: "C", routes: [["/a", () => {}]] }])).toThrow("route /a is claimed by both A and C");
  expect(() => combine([a, { name: "D", go: { a: () => {} } }])).toThrow("key g a is claimed by both A and D");
});
