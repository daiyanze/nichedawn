/** url.ts: view changes on one page written into the address, the history entry's state kept. */
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost/terms?day=2026-12-01#top" });
const { rewrite, setParam, setQuery } = await import("../url");
afterAll(async () => { await GlobalRegistrator.unregister(); });

const here = () => location.pathname + location.search + location.hash;

test("setQuery writes the whole query, leaves empty values out and keeps the path, the hash and the state", () => {
  history.replaceState({ scroll: 40 }, "", here());
  setQuery({ view: "chart", ref: null, q: "", n: 2 });
  expect(here()).toBe("/terms?view=chart&n=2#top");
  expect(history.state).toEqual({ scroll: 40 });
  const len = history.length;
  setQuery(new URLSearchParams("a=1&a=2"));
  expect(here()).toBe("/terms?a=1&a=2#top");
  expect(history.length).toBe(len);
});

test("setQuery with nothing leaves no question mark; another path can be named", () => {
  setQuery({});
  expect(here()).toBe("/terms#top");
  setQuery({ q: "claude export" }, "/items");
  expect(here()).toBe("/items?q=claude+export#top");
});

test("setParam changes one value and keeps the others; null takes it out", () => {
  rewrite("/term?t=ai&m=u");
  setParam("m", "i");
  expect(here()).toBe("/term?t=ai&m=i");
  setParam("m", null);
  expect(here()).toBe("/term?t=ai");
});
