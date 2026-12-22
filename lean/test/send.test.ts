import { describe, expect, test } from "bun:test";
import { createLoader } from "../data";
import { action, createSender, HttpError } from "../send";

const answer = (body: unknown, status = 200) => (async () => Response.json(body, { status })) as unknown as typeof fetch;

describe("createSender", () => {
  test("sends JSON, reads JSON, and forgets the answers a change made old", async () => {
    let n = 0;
    const loader = createLoader({ fetch: async () => Response.json({ n: ++n }) }), seen: [string, RequestInit][] = [];
    const send = createSender({ loader, fetch: (async (u: string, i: RequestInit) => { seen.push([u, i]); return Response.json({ ok: 1 }); }) as unknown as typeof fetch });
    expect(await loader.load<{ n: number }>("/a")).toEqual({ n: 1 });
    expect(await send<{ ok: number }>("/save", { x: 1 })).toEqual({ ok: 1 });
    expect([seen[0][0], seen[0][1].method, seen[0][1].body]).toEqual(["/save", "POST", '{"x":1}']);
    expect(await loader.load<{ n: number }>("/a")).toEqual({ n: 1 });
    await send("/save", {}, { clears: ["/a"] });
    expect(await loader.load<{ n: number }>("/a")).toEqual({ n: 2 });
  });
  test("an answer that is not 2xx is an HttpError with the server's words; so is a loader's", async () => {
    const e = await createSender({ fetch: answer({ error: "Give a name." }, 400) })("/save").catch((x) => x as HttpError) as HttpError;
    expect(e).toBeInstanceOf(HttpError);
    expect([e.status, e.message, e.body]).toEqual([400, "Give a name.", { error: "Give a name." }]);
    const l = await createLoader({ fetch: async () => new Response("nope", { status: 401 }) }).load("/a").catch((x) => x as HttpError) as HttpError;
    expect([l.status, l.message]).toEqual([401, "/a: HTTP 401"]);
  });
});

describe("action", () => {
  test("busy while it runs, once at a time, then done with the result", async () => {
    let open!: (v: number) => void, runs = 0;
    const got: unknown[] = [];
    const a = action((x: string) => { runs++; return new Promise<number>((ok) => { open = ok; }); }, { done: (r, x) => { got.push(r, x); } });
    const first = a.run("a");
    expect(a.busy.value).toBe(true);
    expect(await a.run("b")).toBeUndefined();
    open(7);
    expect(await first).toBe(7);
    expect([runs, got, a.busy.value, a.error.value]).toEqual([1, [7, "a"], false, null]);
  });
  test("a failure is words in error, never thrown, and gone when it runs again", async () => {
    let fail: unknown = new HttpError(400, "Give a name.");
    const a = action(async () => { if (fail) throw fail; return 1; });
    expect(await a.run()).toBeUndefined();
    expect(a.error.value).toBe("Give a name.");
    fail = new TypeError("Failed to fetch");
    await a.run();
    expect(a.error.value).toBe("No connection. Try again.");
    fail = null;
    expect(await a.run()).toBe(1);
    expect(a.error.value).toBeNull();
    const b = action(async () => { throw new HttpError(409, "raw"); }, { failed: (e) => (e as HttpError).status === 409 ? "Taken" : undefined });
    await b.run();
    expect(b.error.value).toBe("Taken");
    b.clear();
    expect(b.error.value).toBeNull();
  });
});
