// A lookup that meets the store's own page for an id with no listing in it: an answer, not a failed read.
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runJob, type Ctx } from "../src/pipeline";
import { DirStore } from "../src/store";
import { SCAN } from "../src/config";

const A = "a".repeat(32), B = "b".repeat(32), C = "c".repeat(32);

test("an empty listing page and a 404 are not errors; a block page is", async () => {
  const retries = SCAN.retries;
  SCAN.retries = 1; // one try each: the block page would otherwise be retried for minutes
  const dir = await mkdtemp(join(tmpdir(), "lookup-"));
  try {
    const store = new DirStore(dir);
    const c: Ctx = {
      store, base: "https://store.test", day: "2026-12-21", run: "r",
      fetchText: async (url: string) => {
        if (url.includes(A)) return `<title>Chrome Web Store</title><script>request:["${A}"]</script>`;
        if (url.includes(B)) throw new Error("HTTP 404");
        return "<title>Sorry</title>";
      },
    };
    await store.putText("tmp/r/need.txt", [A, B, C].join("\n"));
    const r = await runJob(c, { run: "r", day: "2026-12-21", kind: "lookup", k: 0 });
    expect(r.errors).toBe(1);
    expect(r.n).toBe(0);
  } finally {
    SCAN.retries = retries;
    await rm(dir, { recursive: true, force: true });
  }
}, 30_000);
