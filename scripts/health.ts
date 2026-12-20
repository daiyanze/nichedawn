/**
 * Fail when a day's scan had problems, or did not happen. The workflows run it last, after the results are
 * saved, so a failed run (and GitHub's e-mail about it) is the alarm.
 *
 *   bun run health [DATA_DIR] [--day YYYY-MM-DD]
 */
import { join } from "node:path";
import { today } from "../src/pipeline";
import type { Health } from "../src/health";

const args: string[] = process.argv.slice(2);
const di = args.indexOf("--day");
const day = di >= 0 ? args[di + 1] : today();
const data = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--day") ?? "data";

const dayFile = Bun.file(join(data, "runs", day, "day.json"));
if (!(await dayFile.exists())) {
  console.log(`::error::No scan results for ${day}: the scan did not run, or failed before it saved.`);
  process.exit(1);
}
const file = Bun.file(join(data, "runs", day, "health.json"));
if (!(await file.exists())) {
  console.log(`${day}: no health file (a scan from before the checks)`);
  process.exit(0);
}
const h = JSON.parse(await file.text()) as Health;
for (const n of h.notes) console.log(`note: ${n}`);
for (const p of h.problems) console.log(`::error::${p}`);
console.log(h.ok ? `${day}: healthy` : `${day}: ${h.problems.length} problem(s)`);
process.exit(h.ok ? 0 : 1);
