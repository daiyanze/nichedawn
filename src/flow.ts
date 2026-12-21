/** The order of the scan (scripts/scan.ts runs it). */
import { SCAN } from "./config";
import { batches, diff, evidence, finish, findTerms, health, planRefresh, report, replayYear, saveDetails, saveRefresh, sentinels, start, type Ctx, type Job } from "./pipeline";

export interface Runner {
  /** A named step (timed and logged). */
  step<T>(name: string, fn: () => Promise<T>): Promise<T>;
  /** Run fetch batches and return once every one has written its part. */
  dispatch(name: string, jobs: Job[]): Promise<void>;
}

export async function runScan(r: Runner, c: Ctx) {
  const t0 = Date.now();
  // first of all: does the store still read the way the parser expects? (health.ts)
  await r.step("sentinels", () => sentinels(c));
  const s = await r.step("start", () => start(c));
  const job = (kind: Job["kind"], k: number, urls?: string[]): Job => ({ run: c.run, day: c.day, kind, k, urls });
  const nShard = batches(s.shards.length, SCAN.shardsPerBatch);
  await r.dispatch("sitemap", Array.from({ length: nShard }, (_, k) => job("shards", k, s.shards.slice(k * SCAN.shardsPerBatch, (k + 1) * SCAN.shardsPerBatch))));
  const d = await r.step("diff", () => diff(c, nShard, s.prev));
  const nDet = batches(Math.min(d.new, SCAN.maxNew), SCAN.detailsPerBatch);
  if (nDet) await r.dispatch("details", Array.from({ length: nDet }, (_, k) => job("details", k)));
  const t = await r.step("terms", () => findTerms(c, nDet));
  const nLook = batches(t.lookups, SCAN.detailsPerBatch);
  if (nLook) await r.dispatch("lookup", Array.from({ length: nLook }, (_, k) => job("lookup", k)));
  const ev = await r.step("evidence", () => evidence(c, nDet, nLook, { new: d.new, gone: d.gone, ids: d.ids, fresh: t.fresh, prev: s.prev, sweepErrors: t.detailErrors }, t.cats));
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
