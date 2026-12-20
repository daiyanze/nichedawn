/**
 * Fetch the day's rows of the D1 table `extra_items` into DATA_DIR/extra/<day>.json, the file the
 * optional extra data source is read from (see src/extra.ts). Rows of several sources for one term are
 * merged. Prints "changed" when the file is new or different, so a caller knows to run `bun run judge`.
 *
 *   bun run extra [DATA_DIR] [--day YYYY-MM-DD] [--local]
 */
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import { extraKey } from "../src/extra";
import type { Item } from "../src/types";
import { cli, d1 } from "./d1";

const { day, local, data } = cli();
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`bad day ${day}`);
let rows: { term: string; items: string }[] = [];
try {
  rows = JSON.parse(await d1(local, { command: `SELECT term, items FROM extra_items WHERE day='${day}' ORDER BY term, source` }))[0]?.results ?? [];
} catch (e) {
  // no table yet: there is no extra source
  if (!String(e).includes("no such table")) throw e;
}
const out: Record<string, Item[]> = {};
for (const r of rows) {
  try {
    (out[r.term] ??= []).push(...(JSON.parse(r.items) as Item[]));
  } catch {
    /* a row that is not JSON is skipped */
  }
}
const file = join(data, ...extraKey(day).split("/"));
const text = JSON.stringify(out);
const old = (await Bun.file(file).exists()) ? await Bun.file(file).text() : "{}";
if (text !== old) {
  await mkdir(join(data, "extra"), { recursive: true });
  await Bun.write(file, text);
}
console.log(`extra ${day}: ${Object.keys(out).length} term(s), ${text !== old ? "changed" : "unchanged"}`);
