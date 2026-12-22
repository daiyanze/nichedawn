/**
 * Writes down a run of a workflow for the admin pages (src/runs.ts): the last step of scan, firefox, deploy and backup.
 *
 *   bun run ran <job> [DATA_DIR] [--local]
 *
 * The times of the steps come from GitHub (GITHUB_TOKEN, the workflow's own); what the run found comes from RUN_FACTS, a
 * JSON file the job's script leaves behind: { facts, steps, error }. Never fails the run it describes: the workflows
 * give this step continue-on-error.
 */
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { isJob, RUNS_SCHEMA, type RunFacts, type StepRow } from "../src/runs";
import { d1 } from "./d1";

const KEEP_DAYS = 120;
export interface Left { facts?: RunFacts; steps?: StepRow[]; error?: string }
interface GhStep { name: string; conclusion: string | null; started_at: string | null; completed_at: string | null }

/** Leaves something for this file to pick up; does nothing outside a workflow. */
export async function leave(more: Left, path = process.env.RUN_FACTS) {
  if (!path) return;
  const f = Bun.file(path), had = (await f.exists()) ? (JSON.parse(await f.text()) as Left) : {};
  await Bun.write(path, JSON.stringify({ ...had, ...more, facts: { ...had.facts, ...more.facts } }));
}

/** GitHub's own housekeeping around a job's steps. */
const HOUSE = /^(Set up job|Complete job|Post |Run (actions|oven-sh)\/|Run bun install|Write down this run)/;

/** The row of a run, from GitHub's steps and what the job left. `now` ends a step GitHub still calls running. */
export function rowOf(gh: { steps: GhStep[]; started_at: string }, left: Left, status: string, now: number) {
  const at = (s: string | null) => (s ? Date.parse(s) : now);
  const own = gh.steps.filter((s) => s.started_at && !HOUSE.test(s.name) && s.conclusion !== "skipped");
  // the scan times its own parts: they stand for the one step they ran in
  const steps: StepRow[] = [...(left.steps ?? []), ...own.filter((s) => !(left.steps?.length && s.name === "Scan")).map((s): StepRow => [s.name, at(s.started_at), at(s.completed_at)])];
  const broke = gh.steps.find((s) => s.conclusion === "failure"), ok = status === "success";
  const said = ok ? null : (left.facts?.problems?.[0] ?? left.error ?? (broke ? `Stopped at: ${broke.name}` : status === "cancelled" ? "Cancelled" : "Failed")).slice(0, 300);
  return { started: at(gh.started_at), ended: now, ok: ok ? 1 : 0, said, facts: left.facts ?? {}, steps };
}

if (import.meta.main) {
  const [job, dir] = process.argv.slice(2).filter((a: string) => !a.startsWith("--")), local = process.argv.includes("--local"), e = process.env;
  if (!isJob(job)) throw new Error("bun run ran <scan|firefox|deploy|backup> [DATA_DIR]");
  const r = await fetch(`${e.GITHUB_API_URL}/repos/${e.GITHUB_REPOSITORY}/actions/runs/${e.GITHUB_RUN_ID}/attempts/${e.GITHUB_RUN_ATTEMPT}/jobs`, { headers: { Authorization: `Bearer ${e.GITHUB_TOKEN}`, "User-Agent": "nichedawn" } });
  if (!r.ok) throw new Error(`GitHub: HTTP ${r.status}`);
  const gh = ((await r.json()) as { jobs: { steps: GhStep[]; started_at: string }[] }).jobs[0];
  const file = Bun.file(e.RUN_FACTS ?? ""), left: Left = e.RUN_FACTS && (await file.exists()) ? JSON.parse(await file.text()) : {};
  // the day of the data a deploy put up: the newest scan in the data repository
  if (dir) left.facts = { ...left.facts, day: (await readdir(`${dir}/runs`).catch(() => [])).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort().pop() };
  const row = rowOf(gh, left, e.JOB_STATUS ?? "failure", Date.now()), lit = (v: string | null) => (v === null ? "NULL" : `'${v.replaceAll("'", "''")}'`);
  const sql = resolve(".wrangler/ran.sql");
  await Bun.write(sql, `${RUNS_SCHEMA}
INSERT OR REPLACE INTO runs (id, job, started, ended, how, ok, said, facts, steps) VALUES (${lit(`${e.GITHUB_RUN_ID}.${e.GITHUB_RUN_ATTEMPT}`)}, ${lit(job)}, ${row.started}, ${row.ended}, ${lit(e.GITHUB_EVENT_NAME ?? "")}, ${row.ok}, ${lit(row.said)}, ${lit(JSON.stringify(row.facts))}, ${lit(JSON.stringify(row.steps))});
DELETE FROM runs WHERE started < ${Date.now() - KEEP_DAYS * 86400_000};`);
  await d1(local, { file: sql });
  console.log(`${job}: ${row.ok ? "ok" : row.said}, ${row.steps.length} steps written down`);
}
