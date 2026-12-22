/** The weekly reports (src/report.ts) in a data folder: the kept ones, and the weeks that are over but not kept yet. */
import { mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { weekReport, weeksOver, type Report } from "../src/report";
import type { DayData } from "../src/types";

/** Every report, newest first. A kept one is never made again: the scans it came from may be gone, or judged by newer rules. */
export async function readReports(data: string): Promise<{ all: Report[]; made: Report[] }> {
  const dir = join(data, "reports"), runs = join(data, "runs");
  const kept = existsSync(dir) ? await Promise.all((await readdir(dir)).filter((f) => f.endsWith(".json")).map(async (f) => JSON.parse(await Bun.file(join(dir, f)).text()) as Report)) : [];
  const has = new Set(kept.map((r) => r.to)), days = existsSync(runs) ? (await readdir(runs)).filter((d) => existsSync(join(runs, d, "day.json")) && existsSync(join(runs, d, "judged.csv"))) : [];
  const ends = weeksOver(days).filter((end) => !has.has(end)), made: Report[] = [];
  if (ends.length) {
    const scans = await Promise.all(days.map(async (day) => ({ day, meta: (JSON.parse(await Bun.file(join(runs, day, "day.json")).text()) as DayData).meta, judged: await Bun.file(join(runs, day, "judged.csv")).text() })));
    for (const end of ends) { const r = weekReport(end, scans); if (r) made.push(r); }
  }
  return { all: [...kept, ...made].sort((a, b) => (a.to < b.to ? 1 : -1)), made };
}

/** Writes down the weeks that are over. */
export async function keepReports(data: string): Promise<string[]> {
  const { made } = await readReports(data);
  if (made.length) await mkdir(join(data, "reports"), { recursive: true });
  for (const r of made) await Bun.write(join(data, "reports", `${r.to}.json`), JSON.stringify(r));
  return made.map((r) => r.to);
}
