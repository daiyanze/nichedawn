/**
 * What the scan takes from the accounts: the terms and extensions people follow (src/follows.ts), to check and read every day, and the extensions on
 * the Wins page (src/wins.ts) and on people's own lists (src/mine.ts), to read every day. Only the terms and ids are asked for, not whose they are, and the files are
 * not in the data folder, whose files are kept and published. The log of a run can be read by anyone, so it says how many
 * there are and nothing else.
 *
 *   bun run followed [--local]
 */
import { mkdir } from "node:fs/promises";
import { FOLLOWED_ITEMS_SQL, FOLLOWED_SQL } from "../src/follows";
import { MINE_SQL } from "../src/mine";
import { WINS_SQL } from "../src/wins";
import { setFrom } from "../src/reread";
import { REREAD_SQL } from "../src/rereadset";
import { d1 } from "./d1";

const FOLLOWED = ".wrangler/followed.json", WINS = ".wrangler/wins.json", MINE = ".wrangler/mine.json", REREAD = ".wrangler/reread.json";

const list = async (path: string): Promise<string[]> => {
  const f = Bun.file(path);
  return (await f.exists()) ? (JSON.parse(await f.text()) as string[]) : [];
};
/** The lists `bun run followed` wrote; none when it did not run. */
export const readFollowed = (path = FOLLOWED) => list(path);
export const readWins = (path = WINS) => list(path);
export const readMine = (path = MINE) => list(path);
/** How often extensions are read again, as an administrator set it; the first settings when it could not be read. */
export const readReread = async (path = REREAD) => { const f = Bun.file(path); return setFrom((await f.exists()) ? await f.text() : null); };

if (import.meta.main) {
  const ask = async (command: string, what: string): Promise<string[]> => {
    try {
      return (JSON.parse(await d1(process.argv.includes("--local"), { command }, { binding: "ACCOUNTS", name: "nichedawn-accounts" }))[0]?.results as Record<string, string>[]).map((r) => Object.values(r)[0]);
    } catch {
      // the day's scan does not depend on it. Not the message: it could quote the answer
      console.log(`::warning::the ${what} could not be read; the scan goes on without them`);
      return [];
    }
  };
  const terms = await ask(FOLLOWED_SQL, "followed terms"), wins = await ask(WINS_SQL, "extensions on the Wins page"), mine = await ask(MINE_SQL, "extensions on people's own lists"), items = await ask(FOLLOWED_ITEMS_SQL, "followed extensions"), [reread] = await ask(REREAD_SQL, "settings for reading again");
  await mkdir(".wrangler", { recursive: true });
  await Bun.write(FOLLOWED, JSON.stringify(terms));
  await Bun.write(WINS, JSON.stringify(wins));
  await Bun.write(REREAD, reread ?? "");
  await Bun.write(MINE, JSON.stringify([...new Set([...mine, ...items])])); // one list: the scan does the same with both
  console.log(`followed terms: ${terms.length}, extensions on the Wins page: ${wins.length}, on people's own lists: ${mine.length}, followed extensions: ${items.length}, reading again: ${reread ? "as set" : "as at first"}`);
}
