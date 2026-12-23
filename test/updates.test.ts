/** What tells open pages that a new version is up (src/updates.ts): the object behind /api/live and who may connect. */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { announce, live, Updates } from "../src/updates";

const g = globalThis as Record<string, unknown>;
beforeAll(() => { g.WebSocketRequestResponsePair = class { constructor(public request: string, public response: string) {} }; });
afterAll(() => { delete g.WebSocketRequestResponsePair; });

/** The object's surroundings: what it wrote down and the open connections outlive it. */
function state(pages: { send(s: string): void }[]) {
  const kept = new Map<string, unknown>(), auto: string[] = [];
  return { auto, ctx: {
    setWebSocketAutoResponse: (p: { request: string; response: string }) => { auto.push(`${p.request}${p.response}`); },
    storage: { kv: { get: (k: string) => kept.get(k), put: (k: string, v: unknown) => { kept.set(k, v); } } },
    getWebSockets: () => pages,
  } as unknown as DurableObjectState };
}

test("open pages hear a new version once, when the object starts with its code", () => {
  const heard: string[] = [], s = state([{ send: () => { throw new Error("gone"); } }, { send: (v) => { heard.push(v); } }]);
  new Updates(s.ctx, {}, "one");
  expect(heard).toEqual(["one"]);
  // woken again with the same code, as after a deploy that brought only data
  new Updates(s.ctx, {}, "one");
  expect(heard).toEqual(["one"]);
  new Updates(s.ctx, {}, "two");
  expect(heard).toEqual(["one", "two"]);
  expect(s.auto.at(-1)).toBe("?two");
});

test("without a connection it says the version; another site cannot connect", async () => {
  const s = state([]), object = new Updates(s.ctx, {}, "one");
  const env = { UPDATES: { idFromName: (n: string) => n, get: () => object } as unknown as DurableObjectNamespace };
  const ask = (headers: Record<string, string>, e: Parameters<typeof live>[2] = env) => { const url = new URL("https://x.test/api/live"); return live(new Request(url, { headers }), url, e); };
  expect(await (await ask({})).json()).toEqual({ build: "one" });
  expect((await ask({ Upgrade: "websocket", Origin: "https://other.test" })).status).toBe(403);
  expect((await ask({ Upgrade: "websocket" })).status).toBe(403);
  expect((await ask({}, {})).status).toBe(404);
});

test("a new Worker wakes the object until it has the new code, then leaves it alone", async () => {
  const says = ["old", "new", "new"], asked: string[] = [];
  const env = { UPDATES: { idFromName: (n: string) => n, get: () => ({ fetch: async () => { asked.push(says[0]); return Response.json({ build: says.shift() }); } }) } as unknown as DurableObjectNamespace };
  for (let i = 0; i < 4; i++) await announce(env, "new");
  expect(asked).toEqual(["old", "new"]);
});
