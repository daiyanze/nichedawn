/**
 * A dry run of the rolling re-read alone, to see how the store takes today's volume before the daily scan
 * does it: plans the day's re-reads (refresh.ts) from DATA_DIR's latest snapshot and catalog, reads them
 * the way the scan does, and prints the pages, errors, pace and where it stopped. It writes under
 * DATA_DIR (tmp/ and runs/<day>/refresh.csv) but commits nothing; the workflow throws the checkout away.
 *
 *   bun run scripts/refresh-trial.ts [DATA_DIR] [--max N]
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { REFRESH, SCAN, USER_AGENT } from "../src/config";
import { firstError, knownItems, loadCatalog, planRefresh, pool, runJob, saveRefresh, type Ctx } from "../src/pipeline";
import { everyDays } from "../src/refresh";
import { DirStore } from "../src/store";

const HEADERS = { "User-Agent": USER_AGENT, "Accept-Language": "en-US" };
const status = new Map<number, number>();
async function fetchText(url: string) {
  const r = await fetch(url, { headers: HEADERS });
  status.set(r.status, (status.get(r.status) ?? 0) + 1);
  if (r.status === 429 || r.status === 503) {
    const wait = Math.min(Number(r.headers.get("Retry-After")) || 0, 600);
    if (wait > 0) await new Promise((res) => setTimeout(res, wait * 1000));
  }
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.text();
}

const args: string[] = process.argv.slice(2);
const mi = args.indexOf("--max");
const max = mi >= 0 ? Number(args[mi + 1]) : REFRESH.first.max;
const data = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--max") ?? "data";
const day = (await readdir(join(data, "snap"))).filter((f) => /^\d{4}-\d\d-\d\d\.txt$/.test(f)).sort().at(-1)?.slice(0, 10);
if (!day) throw new Error(`no snapshot in ${data}/snap`);
const c: Ctx = { store: new DirStore(data), fetchText, base: process.env.CWS_BASE ?? SCAN.storeBase, day, run: `trial-${day}`, reread: { ...REFRESH.first, max } };

const now = Date.now() / 1000, tiers = new Map<number, number>();
let dated = 0;
for (const x of (await knownItems(c.store, await loadCatalog(c.store))).values()) if (x.created) {
  dated++;
  const e = everyDays(Math.floor((now - x.created) / 86400));
  tiers.set(e, (tiers.get(e) ?? 0) + 1);
}
console.log(`snapshot ${day}; catalog has ${dated} launch dates; by tier (read every N days):`, Object.fromEntries(tiers));

const t0 = performance.now();
const planned = (await planRefresh(c)).refresh;
console.log(`planned ${planned} pages (cap ${max})`);
const n = Math.ceil(planned / SCAN.detailsPerBatch);
let done = 0;
await pool(Array.from({ length: n }, (_, k) => async () => {
  const r = await runJob(c, { run: c.run, day, kind: "refresh", k });
  if (++done % 50 === 0) console.log(`  ${done}/${n} batches, ${((performance.now() - t0) / 1000 / 60).toFixed(1)} min, statuses ${JSON.stringify(Object.fromEntries(status))}`);
  return r;
}), 1);
const res = await saveRefresh(c, n);
const sec = (performance.now() - t0) / 1000;
const out = { planned, ...res, minutes: +(sec / 60).toFixed(1), pagesPerSecond: +(res.read / sec).toFixed(1), statuses: Object.fromEntries(status), firstError: firstError.msg ?? null };
console.log("result", JSON.stringify(out));
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) await Bun.write(summary, "## Re-read trial\n\n```json\n" + JSON.stringify(out, null, 2) + "\n```\n");
