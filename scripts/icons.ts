/**
 * Fill in the icon addresses the scan missed: extensions in the new.csv files of the kept days that have no icon in the
 * backfill or in any later reading. Reads each one's detail page once and writes the addresses to D1's icons table and to
 * runs/<day>/icons.csv. For a one-off gap (the scan dropped icons until 2026-12-21); the daily scan keeps them since.
 *
 *   bun run icons [DATA_DIR] [--local] [--max N]
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { SCAN, USER_AGENT } from "../src/config";
import { csv } from "../src/csv";
import { csvRows } from "../src/full";
import { ICON, parseItems } from "../src/cws";
import { pool, today } from "../src/pipeline";
import { DirStore } from "../src/store";
import { d1 } from "./d1";

const args: string[] = process.argv.slice(2);
const mi = args.indexOf("--max");
const max = mi >= 0 ? Number(args[mi + 1]) : 10_000;
const data = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--max") ?? "data";
const local = args.includes("--local");
const store = new DirStore(data);

/** id -> icon address, from every file that has an icon column */
const have = new Set<string>();
const wanted = new Set<string>();
const files = (await store.list("")).filter((k) => /^backfill\/items-[a-p]\.csv$/.test(k) || /^runs\/[\d-]+\/(new|refresh|icons)\.csv$/.test(k));
for (const k of files) {
  let col = -1;
  for (const r of csvRows((await store.getText(k)) ?? "")) {
    if (col < 0) { col = r.indexOf("icon"); if (col < 0) col = r.length + 99; continue; }
    if (r[col] && ICON.test(r[col])) have.add(r[0]);
    else if (k.endsWith("/new.csv")) wanted.add(r[0]);
  }
}
const missing = [...wanted].filter((i) => !have.has(i));
const ids = missing.slice(0, max);
console.log(`${have.size} extensions have an icon; ${missing.length} new ones do not, reading ${ids.length}`);

const headers = { "User-Agent": USER_AGENT, "Accept-Language": "en-US" };
const got = await pool(ids.map((i) => async () => {
  const r = await fetch(`${SCAN.storeBase}/detail/x/${i}?hl=en`, { headers });
  if (!r.ok) return null;
  return parseItems(await r.text()).get(i)?.icon ?? null;
}));
const day = today();
const rows = ids.map((id, k) => [id, got[k], day] as const).filter((r): r is [string, string, string] => !!r[1]);
console.log(`read ${ids.length} pages: ${rows.length} icons`);
if (!rows.length) process.exit(0);
await store.putText(`runs/${day}/icons.csv`, csv([["id", "icon", "read"], ...rows]));
const lit = (v: string) => `'${v.replaceAll("'", "''")}'`;
const sql = ["CREATE TABLE IF NOT EXISTS icons (id TEXT PRIMARY KEY, url TEXT, read TEXT);"];
for (let i = 0; i < rows.length; i += 50)
  sql.push(`INSERT INTO icons (id, url, read) VALUES\n${rows.slice(i, i + 50).map((r) => `(${r.map(lit).join(",")})`).join(",\n")}\nON CONFLICT (id) DO UPDATE SET url=excluded.url, read=excluded.read;`);
await mkdir(".wrangler", { recursive: true });
const f = resolve(".wrangler/icons.sql");
await Bun.write(f, sql.join("\n"));
await d1(local, { file: f });
console.log(`D1 ${local ? "(local) " : ""}icons: ${rows.length} written`);
