/** The order of the scan (scripts/scan.ts runs it). */
import { SCAN } from "./config";
import { batches, diff, evidence, finish, findTerms, health, planRefresh, report, replayYear, saveDetails, saveRefresh, sentinels, start, type Ctx, type Job } from "./pipeline";

export interface Runner {
  /** A named step (timed and logged). */
  step<T>(name: string, fn: () => Promise<T>): Promise<T>;
  /** Run fetch batches and return once every one has written its part. */
  dispatch(name: string, jobs: Job[]): Promise<void>;
  /** Do nothing for this long. */
  sleep(ms: number): Promise<void>;
}

/**
 * Read the sitemap and compare it with the previous snapshot. A list with nothing new and nothing gone is the
 * previous day's: the store has not rebuilt it yet, so wait and read it again. When it never changes, the scan
 * goes on with what there is and health.ts reports the day.
 */
export async function readSitemap(r: Runner, c: Ctx) {
  for (let waited = 0; ; waited += SCAN.staleEveryMinutes) {
    const s = await r.step("start", () => start(c));
    const n = batches(s.shards.length, SCAN.shardsPerBatch);
    await r.dispatch("sitemap", Array.from({ length: n }, (_, k): Job => ({ run: c.run, day: c.day, kind: "shards", k, urls: s.shards.slice(k * SCAN.shardsPerBatch, (k + 1) * SCAN.shardsPerBatch) })));
    const d = await r.step("diff", () => diff(c, n, s.prev));
    if (!s.prev || d.new || d.gone || waited + SCAN.staleEveryMinutes > SCAN.staleMaxMinutes) return { ...d, prev: s.prev };
    await r.step("sitemap unchanged", async () => ({ waitMinutes: SCAN.staleEveryMinutes, waited }));
    await r.sleep(SCAN.staleEveryMinutes * 60_000);
  }
}

export async function runScan(r: Runner, c: Ctx) {
  const t0 = Date.now();
  // first of all: does the store still read the way the parser expects? (health.ts)
  await r.step("sentinels", () => sentinels(c));
  const d = await readSitemap(r, c);
  const job = (kind: Job["kind"], k: number): Job => ({ run: c.run, day: c.day, kind, k });
  const nDet = batches(Math.min(d.new, SCAN.maxNew), SCAN.detailsPerBatch);
  if (nDet) await r.dispatch("details", Array.from({ length: nDet }, (_, k) => job("details", k)));
  const t = await r.step("terms", () => findTerms(c, nDet));
  const nLook = batches(t.lookups, SCAN.detailsPerBatch);
  if (nLook) await r.dispatch("lookup", Array.from({ length: nLook }, (_, k) => job("lookup", k)));
  const ev = await r.step("evidence", () => evidence(c, nDet, nLook, { new: d.new, gone: d.gone, ids: d.ids, fresh: t.fresh, prev: d.prev, sweepErrors: t.detailErrors }, t.cats));
  const meta = await r.step("report", () => report(c));
  // the past year replayed from the whole store (a minute; it replaces the day's table of what launching late costs)
  await r.step("replay", () => replayYear(c));
  // the day's results are written; now the rolling re-read of the rest of the store (bounded, see REFRESH)
  const planned = (await r.step("refresh plan", () => planRefresh(c))).refresh;
  const nRef = batches(planned, SCAN.detailsPerBatch);
  if (nRef) await r.dispatch("refresh", Array.from({ length: nRef }, (_, k) => job("refresh", k)));
  const ref = await r.step("refresh save", () => saveRefresh(c, nRef));
  // the rest of every detail page read today, for D1 (not the data repository)
  await r.step("details save", () => saveDetails(c, { details: nDet, lookup: nLook, refresh: nRef }));
  const h = await r.step("health", () => health(c, { details: { pages: Math.min(d.new, SCAN.maxNew), errors: t.detailErrors },
    lookups: { pages: ev.lookups + ev.lookupErrors, errors: ev.lookupErrors }, refresh: { pages: planned, ...ref } }));
  await r.step("finish", () => finish(c));
  return { ...meta, seconds: Math.round((Date.now() - t0) / 1000), health: h };
}
