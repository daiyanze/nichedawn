/**
 * Judge a day again from its saved evidence, without fetching anything:
 *
 *   bun run judge [DATA_DIR] [--day YYYY-MM-DD]
 *
 * Use it after a rule or threshold change, or after extra/<day>.json arrived (see src/extra.ts).
 */
import { report, today, type Ctx } from "../src/pipeline";
import { SCAN } from "../src/config";
import { DirStore } from "../src/store";
import { takeRemoved } from "./removed";

const args: string[] = process.argv.slice(2);
const di = args.indexOf("--day");
const day = di >= 0 ? args[di + 1] : today();
const data = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--day") ?? "data";
await takeRemoved(data);
const c: Ctx = { store: new DirStore(data), fetchText: async () => { throw new Error("judge does not fetch"); }, base: SCAN.storeBase, day, run: `judge-${day}` };
const meta = await report(c);
console.log(`judged ${day}:`, JSON.stringify(meta));
