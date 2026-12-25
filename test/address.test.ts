import { expect, test } from "bun:test";
import worker, { type Env } from "../src/index";

/** The files the deploy uploads, as the asset binding would answer: a file is itself, any other address the app shell. */
const env = {
  ASSETS: { fetch: async (r: Request) => new Response(new URL(r.url).pathname === "/landing" ? "landing" : new URL(r.url).pathname === "/panel/sitepanel" ? "panel" : /\.[a-z0-9]+$/.test(new URL(r.url).pathname) ? "file" : "shell") },
} as unknown as Env;
const get = async (path: string) => {
  const r = await worker.fetch(new Request("https://n.example" + path), env, {} as ExecutionContext);
  return [r.status, await r.text()];
};

test("the landing page is at /, the app under /app, and nothing answers the app's old addresses", async () => {
  expect(await get("/")).toEqual([200, "landing"]);
  for (const page of ["/app", "/app/", "/app/terms?scope=all", "/app/day/2026-12-21", "/app/item?id=x"]) expect(await get(page)).toEqual([200, "shell"]);
  for (const file of ["/app.js", "/landing.css", "/docs/en/01-start.md"]) expect(await get(file)).toEqual([200, "file"]);
  // the page of the extension's panel is asked for by its file name and answered from the name the asset store keeps it under
  expect(await get("/panel/sitepanel.html?sample")).toEqual([200, "panel"]);
  for (const old of ["/today", "/terms", "/item?id=x", "/day/2026-12-21", "/landing", "/apple"]) expect((await get(old))[0]).toBe(404);
});
