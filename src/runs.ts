/**
 * The scheduled jobs, for the admin pages: what each run did and how long its steps took. The last step of every workflow
 * writes one row (scripts/ran.ts) into the table runs of the scan's database; this file reads the rows. Pure, no I/O.
 */
import type { AdminFresh, AdminRun, AdminScan, AdminStep, JobName } from "./me";
import { tokyoDay } from "./watch";

export const RUNS_SCHEMA = `CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, job TEXT, started INTEGER, ended INTEGER, how TEXT, ok INTEGER, said TEXT, facts TEXT, steps TEXT);
CREATE INDEX IF NOT EXISTS runs_started ON runs (started);`;

/** The jobs the pages show: their workflow file, and when in Tokyo a day's run should have been done (backup: on Sundays). */
export const JOBS: Record<JobName, { file: string; due: string; weekly?: true }> = {
  scan: { file: "scan.yml", due: "08:00" },
  firefox: { file: "firefox.yml", due: "09:30" },
  deploy: { file: "deploy.yml", due: "09:00" },
  backup: { file: "backup.yml", due: "06:00", weekly: true },
};
export const isJob = (s: unknown): s is JobName => typeof s === "string" && Object.hasOwn(JOBS, s);

/** One step as written down: name, start and end in ms. */
export type StepRow = [name: string, start: number, end: number];
/** What a run found, as far as its job says: numbers and the day of its data. */
export interface RunFacts { day?: string; ids?: number; new?: number; gone?: number; checked?: number; go?: number; read?: number; reread?: number; errors?: number; open?: number; bytes?: number; problems?: string[] }
export interface RunRow { id: string; job: string; started: number; ended: number; how: string; ok: number; said: string | null; facts: string | null; steps: string | null }

const parse = <T>(s: string | null, or: T): T => { try { return s ? (JSON.parse(s) as T) : or; } catch { return or; } };

export const runOf = (r: RunRow): AdminRun => ({ id: r.id, job: r.job as JobName, started: r.started, ended: r.ended, how: r.how, ok: !!r.ok, said: r.said, facts: parse<RunFacts>(r.facts, {}) });

/** The scan's many small steps as the few a person thinks in. */
const PARTS: [id: AdminStep["id"], names: string[]][] = [
  ["check", ["sentinels"]],
  ["list", ["start", "sitemap", "diff", "sitemap unchanged"]],
  ["details", ["details"]],
  ["terms", ["terms", "lookup"]],
  ["judge", ["evidence", "report", "replay"]],
  ["reread", ["refresh plan", "refresh", "refresh save", "details save", "health", "finish"]],
  ["repo", ["Save to the data repository"]],
  ["d1", ["Save to D1"]],
  ["health", ["Health"]],
];

function partsOf(steps: StepRow[]): Omit<AdminStep, "usual" | "slow">[] {
  return PARTS.flatMap(([id, names]) => {
    const mine = steps.filter((s) => names.includes(s[0]));
    return mine.length ? [{ id, start: Math.min(...mine.map((s) => s[1])), end: Math.max(...mine.map((s) => s[2])) }] : [];
  });
}

const middle = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)] : null);
/** A step is slow from twice its usual time, when that is more than this. */
const SLOW_MS = 3 * 60_000;

/** The newest scans with their steps, each beside what that step usually takes (the middle of the other good runs given). */
export function scansOf(rows: RunRow[], n = 3): AdminScan[] {
  const scans = rows.filter((r) => r.job === "scan").map((r) => ({ run: runOf(r), parts: partsOf(parse<StepRow[]>(r.steps, [])) }));
  return scans.filter((s) => s.parts.length).slice(0, n).map(({ run, parts }) => ({
    run,
    steps: parts.map((p) => {
      const usual = middle(scans.filter((s) => s.run.id !== run.id && s.run.ok).flatMap((s) => s.parts.filter((x) => x.id === p.id).map((x) => x.end - x.start)));
      const took = p.end - p.start;
      return { ...p, usual, slow: usual !== null && took > 2 * usual && took - usual > SLOW_MS };
    }),
  }));
}

/** Older than it should be by now, or not there at all. */
export const isBehind = (f: AdminFresh) => f.behind === null || f.behind > 0 || !!f.newer;

const DAY = 86400_000;
const back = (day: string, n: number) => new Date(Date.parse(day) - n * DAY).toISOString().slice(0, 10);
/** The newest day a job should have done by now. */
export function dueDay(job: JobName, now: number): string {
  const today = tokyoDay(now), clock = new Date(now + 9 * 3600_000).toISOString().slice(11, 16), { due, weekly } = JOBS[job];
  if (!weekly) return clock >= due ? today : back(today, 1);
  const since = new Date(Date.parse(today)).getUTCDay(); // days since Sunday
  return back(today, since === 0 && clock < due ? 7 : since);
}

/** How old each kind of data is: what is behind comes first. `days`: newest first; `firefox`: the newest day compared. `open`: how many port gaps the site shows now; without it, what the job said. */
export function freshOf(rows: RunRow[], days: { day: string; ids: number; new: number; gone: number }[], firefox: string | null, now: number, open: number | null = null): AdminFresh[] {
  const runs = rows.map(runOf), good = (job: JobName) => runs.find((r) => r.job === job && r.ok), last = (job: JobName) => runs.find((r) => r.job === job);
  const row = (id: AdminFresh["id"], job: JobName, day: string | null, facts: RunFacts, at: number | null = null): AdminFresh => {
    const due = dueDay(job, now), l = last(job);
    return { id, job, day, at, behind: day === null ? null : Math.max(0, Math.round((Date.parse(due) - Date.parse(day)) / DAY)), facts, failed: l && !l.ok && (day === null || day < due) ? l.said ?? "" : null };
  };
  const scan = runs.find((r) => r.job === "scan" && r.facts.reread !== undefined), site = good("deploy"), backup = good("backup");
  const out = [
    row("list", "scan", days[0]?.day ?? null, days[0] ? { ids: days[0].ids, new: days[0].new, gone: days[0].gone } : {}),
    row("details", "scan", scan?.facts.day ?? null, { reread: scan?.facts.reread }),
    row("firefox", "firefox", firefox, { open: open ?? good("firefox")?.facts.open }),
    { ...row("site", "deploy", site?.facts.day ?? null, {}, site?.ended ?? null), newer: !!site && (good("scan")?.ended ?? 0) > site.ended },
    row("backup", "backup", backup ? tokyoDay(backup.started) : null, { bytes: backup?.facts.bytes }, backup?.ended ?? null),
  ];
  return out.map((f, i) => [f, i] as const).sort((a, b) => Number(isBehind(b[0])) - Number(isBehind(a[0])) || a[1] - b[1]).map(([f]) => f);
}

/** The runs to read back: a push updates the site many times a day, so of those only the last few and the failed ones. */
export const RUNS_SQL = `SELECT * FROM runs WHERE started > ? AND (job <> 'deploy' OR how <> 'push' OR ok = 0 OR id IN (SELECT id FROM runs WHERE job = 'deploy' ORDER BY started DESC LIMIT 5)) ORDER BY started DESC`;
