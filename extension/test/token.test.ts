import { afterEach, expect, test } from "bun:test";
import * as api from "../src/api";
import type { Area } from "../src/cache";
import { DayCache } from "../src/cache";
import { tokenIn, TokenStore } from "../src/token";

const T = `nd_${"aB3".repeat(10)}xy`;
const area = (): Area & { m: Map<string, unknown> } => {
  const m = new Map<string, unknown>();
  return {
    m, get: async (keys) => Object.fromEntries((keys ?? [...m.keys()]).filter((k) => m.has(k)).map((k) => [k, m.get(k)])),
    set: async (o) => { for (const [k, v] of Object.entries(o)) m.set(k, v); }, remove: async (keys) => { for (const k of keys) m.delete(k); },
  };
};
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; api.useToken(async () => null); api.forget(); });

test("the token is found in what was pasted, and other text is not one", () => {
  expect(tokenIn(`  "${T}" `)).toBe(T);
  expect(tokenIn(`Authorization: Bearer ${T}`)).toBe(T);
  expect(tokenIn("ndf_1234")).toBeNull();
  expect(tokenIn("nd_short")).toBeNull();
});

test("the daily cleanup leaves the token", async () => {
  const a = area(), s = new TokenStore(a);
  await s.set(T);
  await new DayCache(a).prune();
  expect(await s.get()).toBe(T);
  await s.drop();
  expect(await s.get()).toBeNull();
});

test("the token goes with a request once there is one, and a 401 says to log in", async () => {
  const seen: (string | null)[] = [];
  globalThis.fetch = (async (_: string, o: RequestInit) => {
    seen.push(new Headers(o.headers).get("Authorization"));
    return seen.at(-1) ? Response.json({}) : Response.json({ error: "Log in" }, { status: 401 });
  }) as unknown as typeof fetch;
  const e = await api.days().catch((x) => x);
  expect(e).toBeInstanceOf(api.ApiError);
  expect(e.kind).toBe("login");
  api.useToken(async () => T);
  expect(await api.days()).toEqual({});
  expect(seen).toEqual([null, `Bearer ${T}`]);
});
