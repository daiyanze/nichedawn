/**
 * Judge a day again from its saved evidence, without fetching anything:
 *
 *   bun run judge [DATA_DIR] [--day YYYY-MM-DD] [--older-rules]
 *
 * With --older-rules it only does so when the day was judged by an older version of the rules (JUDGE.rule), and without --day it takes
 * the newest day there: the staging deploy runs it on its own copy of the data. Never push the result: published calls stay as they are.
 *
 * Use it after a rule or threshold change, or after extra/<day>.json arrived (see src/extra.ts).
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { parseCsv } from "../src/csv";
import { replayYear, report, today, type Ctx } from "../src/pipeline";
import { JUDGE, SCAN } from "../src/config";
import { DirStore } from "../src/store";
import { takeRemoved } from "./removed";

const args: string[] = process.argv.slice(2);
const di = args.indexOf("--day");
const data = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--day") ?? "data";
const older = args.includes("--older-rules");
const newest = async () => (await readdir(join(data, "runs"))).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort().pop() ?? today();
const day = di >= 0 ? args[di + 1] : older ? await newest() : today();
if (older) {
  const [head = [], first = []] = parseCsv(await Bun.file(join(data, "runs", day, "judged.csv")).text().catch(() => ""));
  if (!head.length || Number(first[head.indexOf("rule")] ?? 1) >= JUDGE.rule) {
    console.log(`${day}: judged by version ${JUDGE.rule} already, or not judged at all`);
    process.exit(0);
  }
}
await takeRemoved(data);
const c: Ctx = { store: new DirStore(data), fetchText: async () => { throw new Error("judge does not fetch"); }, base: SCAN.storeBase, day, run: `judge-${day}` };
const meta = await report(c);
await replayYear(c); // report leaves the odds of the day alone in index/payoff.json: the year's go back over them
console.log(`judged ${day}:`, JSON.stringify(meta));
