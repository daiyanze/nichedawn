/**
 * Run the term finder on the past year from the whole store and write what became of the terms it finds.
 * The daily scan does this itself (its "replay" step); this is for running it by hand.
 *
 *   bun run replay [DATA_DIR] [--day YYYY-MM-DD]
 *
 * Reads DATA_DIR/backfill/items-<a..p>.csv and the re-reads (runs/<day>/refresh.csv), writes DATA_DIR/index/replay.json
 * and index/payoff.json (commit and push that repository; the next deploy shows them). About a minute.
 * See src/replay.ts for what it can and cannot say.
 */
import { replayYear, today } from "../src/pipeline";
import { DirStore } from "../src/store";

const args: string[] = process.argv.slice(2);
const di = args.indexOf("--day");
const day = di >= 0 ? args[di + 1] : today();
const data = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--day") ?? "data";
console.log(JSON.stringify(await replayYear({ store: new DirStore(data), fetchText: async () => "", base: "", day, run: `replay-${day}` })));
