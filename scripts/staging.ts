/**
 * Fills the scan's database of the staging site (staging.jsonc) and keeps it up to date with the data repository. Only ever
 * writes to the staging database: it refuses to run without SITE_ENV=staging.
 *
 *   SITE_ENV=staging bun run staging:data [DATA_DIR] [--reseed]
 *
 * An empty database starts from the newest weekly backup of the real one in R2 (backup.yml), or, without one, from the
 * data repository alone; that has everything but the version, permission and rating histories and the Firefox tables.
 * Then every scanned day it does not have yet is added. --reseed empties it first.
 */
import { mkdir, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { RISING_SQL } from "../src/boards";
import { ITEMS_SCHEMA, TALLY_SQL } from "../src/backfill";
import { STORE_NAMES_SQL } from "../src/naming";
import { today } from "../src/pipeline";
import { cli, countTerms, d1, databaseId, daySql, DB, lit, sh, STAGING } from "./d1";
import { chromeInData, savePortIns } from "./portins";
import { countSites } from "./sites";

const BACKUPS = 35; // days to look back for a weekly backup

/** The scanned days a database whose newest day is `newest` does not have. */
export const missing = (days: string[], newest: string | null) => days.filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && (!newest || d > newest)).sort();

/** The names a backup of `now`'s day or the days before it would have, newest first. */
export const backupDays = (now: number, back = BACKUPS) => Array.from({ length: back }, (_, i) => new Date(now + 9 * 3600_000 - i * 86400_000).toISOString().slice(0, 10));

/** What the administrators set on the admin pages (the table settings of the accounts database). */
export interface Setting { key: string; value: string; at: number }
/** SQL that puts settings in, over the ones of the same name. */
export const settingsSql = (all: Setting[]) => all.map((s) => `INSERT INTO settings (key, value, at) VALUES (${lit(s.key)}, ${lit(s.value)}, ${lit(s.at)}) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at;`).join("\n");

if (import.meta.main) {
  if (!STAGING) throw new Error("SITE_ENV=staging is not set: this would write to the real site's database");
  const { data } = cli(), rows = async <T>(command: string) => (JSON.parse(await d1(false, { command }))[0]?.results ?? []) as T[];
  await mkdir(".wrangler", { recursive: true });
  await databaseId(DB);
  const tables = async () => (await rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'")).map((t) => t.name);
  let have = await tables();
  if (process.argv.includes("--reseed") && have.length) {
    await rows(have.map((t) => `DROP TABLE "${t}";`).join(" "));
    have = [];
  }
  if (!have.includes("days")) {
    const bucket = process.env.BUCKET || "nichedawn-backup", gz = resolve(".wrangler/seed.sql.gz"), sql = resolve(".wrangler/seed.sql");
    let from = "";
    for (const day of backupDays(Date.now())) {
      const p = Bun.spawn(["bunx", "wrangler", "r2", "object", "get", `${bucket}/d1/${day}.sql.gz`, "--file", gz, "--remote"], { stdout: "ignore", stderr: "ignore" });
      if ((await p.exited) === 0) { from = day; break; }
    }
    if (from) {
      console.log(`starting from the backup of ${from}`);
      await sh(["bash", "-c", `gunzip -c "$1" > "$2"`, "-", gz, sql]);
      await d1(false, { file: sql });
      await rm(sql); await rm(gz);
    } else {
      console.log("no backup found: starting from the data repository");
      await sh(["bun", "run", "backfill:import", "--from-data", data]);
    }
  }
  const newest = (await tables()).includes("days") ? (await rows<{ day: string | null }>("SELECT max(day) AS day FROM days"))[0]?.day ?? null : null;
  let added = 0;
  for (const day of missing(await readdir(join(data, "runs")).catch(() => []), newest)) {
    if (!(await Bun.file(join(data, "runs", day, "day.json")).exists())) continue;
    const file = resolve(`.wrangler/d1-${day}.sql`);
    await Bun.write(file, await daySql(data, day));
    await d1(false, { file });
    console.log(`${day} added`);
    added++;
  }
  // a day's SQL brings new tables and indexes; without a new day the code just merged gets its own here
  if (!added) await d1(false, { command: ITEMS_SCHEMA });
  // a day's SQL counts the store itself; without a new day, a copy from before there were counts gets them here
  const now = await tables();
  if (!added && !now.includes("tallies")) {
    const file = resolve(".wrangler/tally.sql");
    await Bun.write(file, ITEMS_SCHEMA + TALLY_SQL);
    await d1(false, { file });
  }
  if (!added) await d1(false, { command: RISING_SQL });
  if (added || !now.includes("name_terms")) await countTerms(false);
  // Firefox's names for the name check: a backup from before there was one has only the table they are packed from
  if (now.includes("store_items") && (added || !now.includes("store_names"))) await d1(false, { command: STORE_NAMES_SQL });
  // the list of what only Firefox has (scripts/portins.ts): the backup may be from before there was one. The site does without it
  if (added || !now.includes("port_items")) await savePortIns(today(), false, () => chromeInData(data)).catch((e) => console.log(`::warning::what only Firefox has was not worked out: ${String(e).slice(0, 300)}`));
  // the extensions of each website (scripts/sites.ts). Manifests are not in the data repository, so they are read (never written) in the real database
  if (added || !now.includes("sites")) await countSites(today(), false, "nichedawn").catch((e) => console.log(`::warning::the extensions of each website were not counted: ${String(e).slice(0, 300)}`));
}
