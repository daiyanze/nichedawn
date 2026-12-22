// The scan waits for the store's new sitemap (flow.ts, readSitemap).
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SCAN } from "../src/config";
import { readSitemap, type Runner } from "../src/flow";
import { runJob, type Ctx } from "../src/pipeline";
import { DirStore } from "../src/store";

const id = (c: string) => c.repeat(32);
const { minIds } = SCAN;
beforeAll(() => void (SCAN.minIds = 1));
afterAll(() => void (SCAN.minIds = minIds));

/** A store that lists `before` until its sitemap has been read `reads` times, then `after`. */
async function scan(before: string[], after: string[], reads: number, prev = true) {
  const store = new DirStore(await mkdtemp(join(tmpdir(), "sitemap-")));
  if (prev) await store.putText("snap/2026-12-21.txt", before.map((c) => `${id(c)}\tx`).join("\n"));
  let read = 0;
  const base = "https://chromewebstore.google.com";
  const fetchText = async (url: string) => url.endsWith("/sitemap")
    ? `<loc>${base}/sitemap?shard=0</loc>`
    : (read++ < reads ? before : after).map((c) => `<loc>${base}/detail/x/${id(c)}</loc>`).join("");
  const c: Ctx = { store, fetchText, base, day: "2026-12-22", run: "t" };
  const sleeps: number[] = [];
  const r: Runner = {
    step: (_, fn) => fn(),
    dispatch: async (_, jobs) => { for (const j of jobs) await runJob(c, j); },
    sleep: async (ms) => void sleeps.push(ms),
  };
  const d = await readSitemap(r, c);
  return { d, sleeps, snap: await store.getText("snap/2026-12-22.txt") };
}

test("a new list is taken at once", async () => {
  const { d, sleeps } = await scan(["a", "b"], ["a", "c", "d"], 0);
  expect(d).toEqual({ ids: 3, new: 2, gone: 1, prev: "2026-12-21" });
  expect(sleeps).toEqual([]);
});
test("the previous day's list is read again until it changes, and the snapshot is the new one", async () => {
  const { d, sleeps, snap } = await scan(["a", "b"], ["a", "b", "c"], 3);
  expect(d).toMatchObject({ ids: 3, new: 1, gone: 0 });
  expect(sleeps).toEqual(Array(3).fill(SCAN.staleEveryMinutes * 60_000));
  expect(snap).toContain(id("c"));
});
test("a list that never changes is given up on after staleMaxMinutes", async () => {
  const { d, sleeps } = await scan(["a", "b"], ["c"], Infinity);
  expect(d).toMatchObject({ new: 0, gone: 0 });
  expect(sleeps.length * SCAN.staleEveryMinutes).toBe(SCAN.staleMaxMinutes);
});
test("the first scan has nothing to compare with and does not wait", async () => {
  expect((await scan(["a"], ["a"], 0, false)).sleeps).toEqual([]);
});
