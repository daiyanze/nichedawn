/**
 * Copy what `bun run backfill` read into the data repository and into D1.
 *
 *   bun run backfill:import [OUT_DIR] [DATA_DIR] [--local] [--no-d1] [--no-data]
 *
 * Data repository: DATA_DIR/backfill/items-<a..p>.csv (commit and push them yourself; this script only
 * writes the files). D1: tables `items` (one row per extension) and `users` (the count on the day it
 * was read). Both keep the newer reading, so running it twice, or after a second backfill, is safe.
 * D1 needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID, as `bun run d1` does; --local writes to the
 * local wrangler database instead.
 *
 *   bun run backfill:import --from-data [DATA_DIR] [--local]
 *
 * D1 only, from the files already in the data repository (no OUT_DIR needed): what backfill-d1.yml runs.
 */
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { csvRow, itemsSql, parseReads, rowsSql, shardFiles, TALLY_SQL } from "../src/backfill";
import { parseCsv } from "../src/csv";
import { DirStore } from "../src/store";
import { d1 } from "./d1";

const args: string[] = process.argv.slice(2);
const fromData = args.includes("--from-data");
const paths = args.filter((a) => !a.startsWith("--"));
const [out = "backfill", data = "data"] = fromData ? ["", paths[0] ?? "data"] : paths;
const local = args.includes("--local");

let parts: string[] = [];
if (fromData) {
  const store = new DirStore(data);
  const rows: (string | number)[][] = [];
  for (const k of (await store.list("backfill/")).sort()) {
    if (!/^backfill\/items-[a-p]\.csv$/.test(k)) continue;
    for (const r of parseCsv((await store.getText(k)) ?? "").slice(1)) {
      const x = csvRow(r);
      if (x) rows.push(x);
    }
  }
  if (!rows.length) throw new Error(`no backfill/items-<a..p>.csv under ${data}`);
  console.log(`${rows.length} extensions in ${join(data, "backfill")}`);
  parts = rowsSql(rows);
} else {
  const file = Bun.file(join(out, "items.jsonl"));
  if (!(await file.exists())) throw new Error(`${join(out, "items.jsonl")} not found: run \`bun run backfill ${out}\` first`);
  const reads = parseReads(await file.text());
  console.log(`${reads.size} extensions in ${out}`);

  if (!args.includes("--no-data")) {
    const store = new DirStore(data);
    const old: Record<string, string> = {};
    for (const k of await store.list("backfill/")) if (/^backfill\/items-[a-p]\.csv$/.test(k)) old[k] = (await store.getText(k)) ?? "";
    const files = shardFiles(reads.values(), old);
    for (const [k, text] of Object.entries(files)) await store.putText(k, text);
    console.log(`data: wrote ${Object.keys(files).length} files under ${join(data, "backfill")} (commit and push that repository)`);
  }
  if (!args.includes("--no-d1")) parts = itemsSql(reads.values());
}

if (!args.includes("--no-d1")) {
  await mkdir(".wrangler", { recursive: true });
  for (let i = 0; i < parts.length; i++) {
    const f = resolve(`.wrangler/backfill-${i}.sql`);
    await Bun.write(f, parts[i]);
    await d1(local, { file: f });
    console.log(`D1 ${local ? "(local) " : ""}part ${i + 1}/${parts.length}`);
  }
  const tally = resolve(".wrangler/backfill-tally.sql");
  await Bun.write(tally, TALLY_SQL);
  await d1(local, { file: tally });
  const check = await d1(local, { command: "SELECT (SELECT count(*) FROM items) AS items, (SELECT count(*) FROM users) AS users, (SELECT min(created) FROM items) AS oldest" });
  console.log(`D1 ${local ? "(local) " : ""}now:`, JSON.stringify(JSON.parse(check)[0]?.results?.[0] ?? check));
}
