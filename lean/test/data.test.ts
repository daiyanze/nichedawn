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
