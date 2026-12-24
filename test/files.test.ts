// Which files of the scan a person may read by their address.
import { expect, test } from "bun:test";
import { internal } from "../src/features";
import { site } from "./help/site";

test("the files nobody's page reads are closed, also under another spelling, and to an account; an administrator may look", async () => {
  const s = site({ LOGIN: "try" }), boss = s.browser(), ann = s.browser(), out = s.browser();
  await boss.byCode("boss@x.test");
  await ann.byCode("ann@x.test");
  for (const p of ["/data/names/0.txt", "/data/sitemap.xml", "/data/index/wins.json", "/data/index/latest.csv", "/data/index/history.json", "/data/runs/2026-12-23/briefs.json", "/data/runs/2026-12-23/refresh.csv", "/data/runs/2026-12-23/evidence.json", "/data/runs/2026-12-23/mine.json", "/%64ata/names/0.txt", "/data/%6eames/0.txt", "/data//names/0.txt"]) {
    expect([p, internal(p), (await ann.ask(p)).status, (await out.ask(p)).ok]).toEqual([p, true, 404, false]);
  }
  expect((await boss.ask("/data/names/0.txt")).status).toBe(200);
  // what the pages and the browser extension read
  for (const p of ["/data/index/days.json", "/data/devs.json", "/data/listed.bin"])
    expect([p, (await ann.ask(p)).status]).toEqual([p, 200]);
  // downloads are stopped until an administrator starts them
  for (const p of ["/data/runs/2026-12-23/new.csv", "/data/runs/2026-12-23/gaps.json", "/data/export/terms.csv"])
    expect([p, (await ann.ask(p)).status]).toEqual([p, 403]);
});
