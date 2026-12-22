/**
 * The extensions taken off the site on request (the table `removed`, src/removed.ts), for the scan and the build: writes
 * DATA_DIR/removed.json, which the scan leaves out of what it reads from the store, and takes them out of every file
 * already in DATA_DIR. The scan and the deploy run it first.
 *
 *   bun run removed [DATA_DIR] [--local]
 */
import { join } from "node:path";
import { REMOVED } from "../src/config";
import { csv, parseCsv } from "../src/csv";
import { scrub, type Removed } from "../src/removed";
import { DirStore, type Store } from "../src/store";
import { cli, d1 } from "./d1";

const FILE = "removed.json";

/** Adds the list `bun run removed` wrote to config.REMOVED, which everything that reads the store looks at. */
export async function takeRemoved(data: string): Promise<void> {
  const f = Bun.file(join(data, FILE));
  if (await f.exists()) for (const x of JSON.parse(await f.text()) as Removed[]) if (!REMOVED.includes(x.id)) REMOVED.push(x.id);
}

/** Takes the extensions out of the files; gives the names of the files changed. */
export async function scrubAll(st: Store, list: Removed[]): Promise<string[]> {
  const changed: string[] = [];
  if (!list.length) return changed;
  for (const k of await st.list("")) {
    if (k === FILE || !/\.(json|jsonl|csv|md|txt)$/.test(k)) continue;
    try {
      const out = scrub(k, (await st.getText(k)) ?? "", list, { parse: parseCsv, write: csv });
      if (out !== null) { await st.putText(k, out); changed.push(k); }
    } catch (e) {
      // one file that cannot be read must not stop the day's scan
      console.log(`::warning::${k} may still name a removed extension: ${String(e).slice(0, 200)}`);
    }
  }
  return changed;
}

if (import.meta.main) {
  const { data, local } = cli(), st = new DirStore(data);
  let list = JSON.parse((await st.getText(FILE)) ?? "[]") as Removed[];
  try {
    list = JSON.parse(await d1(local, { command: "SELECT id, coalesce(name, '') AS name FROM removed ORDER BY id" }))[0]?.results ?? [];
  } catch (e) {
    // no table: nobody has asked yet. Anything else: the list of the last run is better than none
    if (/no such table/i.test(String(e))) list = [];
    else console.log(`::warning::the list of removed extensions could not be read, using the last one: ${String(e).slice(0, 200)}`);
  }
  for (const id of REMOVED) if (!list.some((x) => x.id === id)) list.push({ id, name: "" });
  await st.putText(FILE, JSON.stringify(list));
  const changed = await scrubAll(st, list);
  console.log(`removed on request: ${list.length}; ${changed.length} file(s) changed`);
}
