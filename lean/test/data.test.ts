import { expect, test } from "bun:test";
import { createLoader } from "../data";

test("one fetch per address, shared by every ask", async () => {
  let calls = 0;
  const l = createLoader({ fetch: async () => { calls++; return new Response('{"a":1}'); } });
  const [x, y] = await Promise.all([l.load<{ a: number }>("/x.json"), l.load("/x.json")]);
  expect(x.a).toBe(1);
  expect(y).toBe(x);
  expect(calls).toBe(1);
  l.clear("/x.json");
  await l.load("/x.json");
  expect(calls).toBe(2);
});

test("a failed read is not kept: the next ask tries again", async () => {
  let calls = 0;
  const l = createLoader({ fetch: async () => (++calls === 1 ? new Response("no", { status: 503 }) : new Response("[1]")) });
  await expect(l.load("/y.json")).rejects.toThrow("/y.json: HTTP 503");
  expect(await l.load<number[]>("/y.json")).toEqual([1]);
  expect(calls).toBe(2);
});

test("prefetch swallows failures", async () => {
  const l = createLoader({ fetch: async () => { throw new Error("offline"); } });
  l.prefetch(["/z.json"]);
  await new Promise((r) => setTimeout(r, 0));
  await expect(l.load("/z.json")).rejects.toThrow("offline");
});

test("a read tied to a signal stops waiting when it aborts; the file is still kept for the next ask", async () => {
  let reads = 0, answer: (r: Response) => void = () => {};
  const page = new AbortController();
  const data = createLoader({ signal: () => page.signal, fetch: () => (reads++, new Promise((ok) => (answer = ok))) });
  const tied = data.load("/a.json");
  const free = data.load<number>("/a.json", { signal: null });
  page.abort();
  await expect(tied).rejects.toMatchObject({ name: "AbortError" });
  answer(new Response("7"));
  expect(await free).toBe(7);
  expect(await data.load("/a.json", { signal: null })).toBe(7);
  expect(reads).toBe(1);
  await expect(data.load("/a.json")).rejects.toMatchObject({ name: "AbortError" }); // already aborted
});

test("maxAge: an answer older than that is read again at the next ask; a newer one is shared", async () => {
  let reads = 0, t = 0;
  const l = createLoader({ maxAge: 1000, now: () => t, fetch: async () => new Response(String(++reads)) });
  expect(await l.load<number>("/d.json")).toBe(1);
  t = 999;
  expect(await l.load<number>("/d.json")).toBe(1);
  t = 1000;
  expect(await l.load<number>("/d.json")).toBe(2);
  expect(await l.load<number>("/d.json")).toBe(2);
});

test("maxAge: a failed read again does not throw out a newer answer", async () => {
  let n = 0, t = 0, fail: (e: Error) => void = () => {};
  const l = createLoader({ maxAge: 10, now: () => t, fetch: () => (++n === 1 ? new Promise((_, no) => (fail = no)) : Promise.resolve(new Response("5"))) });
  const first = l.load("/e.json");
  t = 20;
  expect(await l.load<number>("/e.json")).toBe(5);
  fail(new Error("late"));
  await expect(first).rejects.toThrow("late");
  expect(await l.load<number>("/e.json")).toBe(5);
  expect(n).toBe(2);
});
