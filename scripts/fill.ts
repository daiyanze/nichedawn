/**
 * Copies the days into D1 that the scan kept in the data repository but could not save there (.github/workflows/fill.yml).
 *
 *   bun run fill --check                      which of the last days D1 lacks, as `days=` for the workflow
 *   bun run fill DATA_DIR --days "<day> ..."  copies them, the oldest first, and again every later day
 *
 * The later days again: D1 keeps a count or a number of ratings only when it differs from the one before, so what a later day read is
 * worked out anew once the day before it is there.
 *
 * The pages read that day (details.jsonl) are not in the data repository: the scan puts them in the R2 bucket of the backups,
 * and they are taken from there.
 */
import { appendFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { today } from "../src/pipeline";
import { again, d1, reason, saveDay, sh } from "./d1";

const BACK = 7; // days looked at: a day older than that is copied by hand
const BUCKET = process.env.BACKUP_BUCKET || "nichedawn-backup";
export const keptAt = (day: string) => `${BUCKET}/details/${day}.jsonl.gz`;

/** The days up to `now` that are not in `have`, looking BACK days back and not before the first day there is. */
export function missing(have: string[], now: string, back = BACK): string[] {
  const first = [...have].sort()[0], out: string[] = [];
  for (let k = back - 1; k >= 0; k--) {
    const day = new Date(Date.parse(now) - k * 864e5).toISOString().slice(0, 10);
    if (first && day > first && !have.includes(day)) out.push(day);
  }
  return out;
}

/** Puts the day's details.jsonl in its place. False when none was kept; any other trouble is thrown, as a day saved without it would count as done. */
export async function takeDetails(data: string, day: string, run = sh): Promise<boolean> {
  const gz = join(data, "runs", day, "details.jsonl.gz");
  try {
    await again(() => run(["bunx", "wrangler", "r2", "object", "get", keptAt(day), "--file", gz, "--remote"]).catch((e) => {
      if (NONE.test(String(e))) return "";
      throw e;
    }));
    const f = Bun.file(gz);
    if (!(await f.exists())) return false;
    await Bun.write(join(data, "runs", day, "details.jsonl"), Bun.gunzipSync(new Uint8Array(await f.arrayBuffer())));
    return true;
  } finally {
    await Bun.file(gz).delete().catch(() => {});
  }
}
/** The days to copy, in order: those asked for, and each later one the data repository has. */
export const plan = (asked: string[], kept: string[]) => kept.filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && asked.some((a) => a <= d)).sort();

const NONE = /specified key does not exist|object not found|\b404\b/i;

if (import.meta.main) {
  const args: string[] = process.argv.slice(2), at = args.indexOf("--days"), out = process.env.GITHUB_OUTPUT;
  if (args.includes("--check")) {
    const have = (JSON.parse(await again(() => d1(false, { command: "SELECT day FROM days ORDER BY day DESC LIMIT 60" }))) as { results?: { day: string }[] }[])[0]?.results?.map((r) => r.day) ?? [];
    const days = missing(have, today());
    console.log(days.length ? `not in D1: ${days.join(", ")}` : "D1 has every one of the last days");
    if (out) await appendFile(out, `days=${days.join(" ")}\n`);
  } else {
    const data = args[0], days = (args[at + 1] ?? "").split(" ").filter(Boolean).sort(), failed: string[] = [];
    if (!data || at < 0 || !days.length || days.some((d) => !/^\d{4}-\d\d-\d\d$/.test(d))) throw new Error('bun run fill DATA_DIR --days "2026-12-26 2026-12-27"');
    const kept: string[] = [];
    for (const day of await readdir(join(data, "runs"))) if (await Bun.file(join(data, "runs", day, "day.json")).exists()) kept.push(day);
    for (const day of days.filter((d) => !kept.includes(d))) console.log(`::warning::${day}: the scan kept no results, so there is nothing to copy`);
    let filled = false;
    for (const day of plan(days.filter((d) => kept.includes(d)), kept)) {
      if (!days.includes(day) && !filled) continue; // nothing before it changed
      try {
        if (!(await takeDetails(data, day)) && days.includes(day)) console.log(`::warning::${day}: the pages read that day were not kept. Permissions, versions and ratings come with the next read of each extension`);
        await saveDay(data, day, false);
        filled = true;
      } catch (e) {
        failed.push(day);
        console.log(`::error::${day} could not be copied to D1: ${reason(e)}`);
      }
    }
    if (failed.length) process.exit(1);
  }
}
