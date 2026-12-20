/**
 * Add the reading of every term (status, early score and its parts, tags) to days judged before the scan wrote it:
 *
 *   bun run rescore [DATA_DIR] [--day YYYY-MM-DD ...]     (no --day: every day in DATA_DIR/runs that lacks the columns)
 *
 * The verdict, score and reasons of a past day are left exactly as they were published: nothing is judged again.
 * The new columns are worked out from the numbers already in the day's judged.csv, by the same rules as the scan
 * (src/score.ts). One tag cannot be known from those numbers, `single-publisher`, and is never set here.
 * Then `bun run d1 DATA_DIR --day <day>` copies the day into D1.
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { csv, parseCsv } from "../src/csv";
import { earlyParts, earlyScore, statusOf, tagsOf } from "../src/score";

export const READING = ["status", "early", "s_early", "s_growth", "s_followers", "tags"];

/** judged.csv text -> the same text with the reading columns added, or null when it already has them (or has no rows). */
export function addReading(text: string): string | null {
  const [head, ...rows] = parseCsv(text).filter((r) => r.length > 1);
  if (!head || head.includes("status")) return null;
  const at = (r: string[], k: string) => r[head.indexOf(k)] ?? "";
  const num = (r: string[], k: string) => { const v = Number(at(r, k)); return Number.isFinite(v) ? v : 0; };
  const out = rows.map((r) => {
    const age = num(r, "wave_days"), pace = num(r, "leader_pace"), fpace = num(r, "best_follower_pace"), entrants = num(r, "entrants");
    const p = earlyParts(age, pace, fpace, entrants);
    return [...r, statusOf({ big: num(r, "n_10k_plus"), reasons: at(r, "reasons"), entrants, age, pace }), earlyScore(age, pace, fpace, entrants),
      p.early, p.growth, p.followers, tagsOf({ term: at(r, "term"), entrants, publishers: Infinity, followerPace: fpace }).join("|")];
  });
  return csv([[...head, ...READING], ...out]);
}

if (import.meta.main) {
  const args: string[] = process.argv.slice(2);
  const days = args.flatMap((a, i) => (args[i - 1] === "--day" ? [a] : []));
  const data = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--day") ?? "data";
  const all = days.length ? days : (await readdir(join(data, "runs"))).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const done: string[] = [];
  for (const day of all) {
    const f = Bun.file(join(data, "runs", day, "judged.csv"));
    const next = (await f.exists()) ? addReading(await f.text()) : null;
    if (next === null) continue;
    await Bun.write(f, next);
    done.push(day);
  }
  // one day per line, so a workflow can loop over the output
  console.log(done.join("\n"));
}
