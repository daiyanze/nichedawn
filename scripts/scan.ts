/**
 * The daily scan, as one command. Results go into DATA_DIR (the data repository's checkout in GitHub Actions).
 *
 *   bun run scan [DATA_DIR] [--day YYYY-MM-DD]      (DATA_DIR defaults to ./data)
 *
 * DATA_DIR keeps: snap/ (the last 2 store snapshots, to find what is new), catalog/items.json (every
 * extension read so far), runs/<day>/ (evidence.json, report.csv, judged.csv, new.csv, summary.md,
 * new.txt, day.json; 30 days), index/ (days.json, terms.json; 90 days), reports/ (one file a week, kept).
 *
 * Before anything else it reads a few well-known extensions (src/health.ts) and stops when they do not read as
 * known; at the end it writes runs/<day>/health.json.
 *
 * It reads the store's sitemap and extension detail pages, nothing else, as USER_AGENT.
 */
import { runScan, type Runner } from "../src/flow";
import { firstError, pool, runJob, today, type Ctx } from "../src/pipeline";
import { OWN_EXTENSION, SCAN, USER_AGENT } from "../src/config";
import type { StepRow } from "../src/runs";
import { DirStore } from "../src/store";
import { readFollowed, readMine, readReread, readWins } from "./followed";
import { leave } from "./ran";
import { takeRemoved } from "./removed";
import { keepReports } from "./reports";

const HEADERS = { "User-Agent": USER_AGENT, "Accept-Language": "en-US" };
async function fetchText(url: string) {
  const r = await fetch(url, { headers: HEADERS });
  if (r.status === 429 || r.status === 503) {
    // the store asks us to wait: do, then let the caller's retry go again
    const wait = Math.min(Number(r.headers.get("Retry-After")) || 0, 600);
    if (wait > 0) await new Promise((res) => setTimeout(res, wait * 1000));
  }
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.text();
}

const args: string[] = process.argv.slice(2);
const di = args.indexOf("--day");
const day = di >= 0 ? args[di + 1] : today();
const data = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--day") ?? "data";
await takeRemoved(data);
const c: Ctx = { store: new DirStore(data), fetchText, base: process.env.CWS_BASE ?? SCAN.storeBase, day, run: `scan-${day}`, followed: await readFollowed(), wins: [...await readWins(), ...(OWN_EXTENSION ? [OWN_EXTENSION] : [])], mine: await readMine(), reread: await readReread() };

/** Each step with its times, for the admin pages (scripts/ran.ts). */
const steps: StepRow[] = [];
const runner: Runner = {
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  async step(name, fn) {
    const t = performance.now(), t0 = Date.now();
    const r = await fn();
    steps.push([name, t0, Date.now()]);
    const s = JSON.stringify(r);
    console.log(`${name.padEnd(18)} ${((performance.now() - t) / 1000).toFixed(1).padStart(6)}s  ${s.length < 160 ? s : s.slice(0, 157) + "..."}`);
    return r;
  },
  async dispatch(name, jobs) {
    const t = performance.now(), t0 = Date.now();
    // one batch at a time, SCAN.connections (4) requests in flight: we scan once a day, so slow and polite
    const res = await pool(jobs.map((j) => () => runJob(c, j)), 1);
    steps.push([name, t0, Date.now()]);
    const errors = res.reduce((s, r) => s + (r?.errors ?? 1), 0);
    console.log(`${name.padEnd(18)} ${((performance.now() - t) / 1000).toFixed(1).padStart(6)}s  ${jobs.length} batches, ${errors} errors${errors && firstError.msg ? ` (first: ${firstError.msg})` : ""}`);
  },
};

const out = await runScan(runner, c).catch(async (e) => {
  await leave({ steps, error: e instanceof Error ? e.message : String(e) });
  throw e;
});
console.log("done", out);
// a week that is over is written down while its scans are still here (src/report.ts); a problem with it is not a problem of the scan
console.log("weekly reports", await keepReports(data).catch((e) => { console.log(`::warning::the weekly report could not be written: ${e}`); return []; }));
{
  const n = out.health.counts;
  await leave({ steps, facts: { day, ids: out.ids, new: out.new, gone: out.gone, checked: out.checked, go: out.go, reread: n.refresh.read, errors: n.details.errors + n.lookups.errors + n.refresh.errors, problems: out.health.problems } });
}
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) {
  const md = (await c.store.getText(`runs/${day}/summary.md`)) ?? "";
  const lines = [...out.health.problems.map((p) => `- **Problem:** ${p}`), ...out.health.notes.map((n) => `- Note: ${n}`)];
  await Bun.write(summary, md + `\n\n${out.ids} ids, ${out.new} new, ${out.gone} delisted, ${out.seconds}s.\n` + (lines.length ? `\n## Health\n\n${lines.join("\n")}\n` : ""));
}
// the results are written either way; `bun run health` (the workflow's last step) fails the run on the problems
for (const p of out.health.problems) console.log(`::warning::${p}`);
