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

test("a detail page read by the scan keeps its icon address (new.csv and refresh.csv carry it)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "details-"));
  try {
    const store = new DirStore(dir);
    const url = "https://lh3.googleusercontent.com/3ZU5aHnsnQ-Q";
    const rec = [A, url, "Tab Sorter", 4.5, 10, "img", "desc", "x.example", 1, null, null, ["productivity/tools"], 1, null, 1200, 1, "img", [1_800_000_000, 0]];
    const page = `<script>AF_initDataCallback({key: 'ds:0', hash: '1', data:${JSON.stringify([rec])}, sideChannel: {}});</script><script>request:["${A}"]</script>`;
    const c: Ctx = { store, base: "https://store.test", day: "2026-12-21", run: "r", fetchText: async () => page };
    await store.putText("tmp/r/new.txt", A);
    await runJob(c, { run: "r", day: "2026-12-21", kind: "details", k: 0 });
    const part = JSON.parse((await store.getText("tmp/r/details/0.json"))!);
    expect(part.data[A].icon).toBe(url);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
