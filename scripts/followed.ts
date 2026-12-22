/**
 * The terms people follow (src/follows.ts), for the scan to check every day: writes them to FOLLOWED. Only the terms are asked
 * for, not whose they are, and the file is not in the data folder, whose files are kept and published. The log of a run can be
 * read by anyone, so it says how many there are and nothing else.
 *
 *   bun run followed [--local]
 */
import { mkdir } from "node:fs/promises";
import { FOLLOWED_SQL } from "../src/follows";
import { d1 } from "./d1";

const FOLLOWED = ".wrangler/followed.json";

/** The list `bun run followed` wrote; none when it did not run. */
export async function readFollowed(path = FOLLOWED): Promise<string[]> {
  const f = Bun.file(path);
  return (await f.exists()) ? (JSON.parse(await f.text()) as string[]) : [];
}

if (import.meta.main) {
  let terms: string[] = [];
  try {
    terms = (JSON.parse(await d1(process.argv.includes("--local"), { command: FOLLOWED_SQL }, { binding: "ACCOUNTS", name: "nichedawn-accounts" }))[0]?.results as { term: string }[]).map((r) => r.term);
  } catch {
    // the day's scan does not depend on it. Not the message: it could quote the answer
    console.log("::warning::the followed terms could not be read; the scan goes on without them");
  }
  await mkdir(".wrangler", { recursive: true });
  await Bun.write(FOLLOWED, JSON.stringify(terms));
  console.log(`followed terms: ${terms.length}`);
}
