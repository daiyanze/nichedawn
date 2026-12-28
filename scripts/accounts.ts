/**
 * The accounts database (src/auth.ts): made when it is not there, then every file of migrations/accounts that it has not
 * run yet. The deploy runs this before the Worker goes up, so new code never meets old tables. A migration only ever
 * adds: change a file that has run and nothing happens, so write the next one instead.
 *
 *   bun run accounts [--local] [--reseed]     --local: the database of `wrangler dev`
 *
 * For the staging site (SITE_ENV=staging) it also copies the settings of the real site's admin pages: who may use what and how
 * often a day, and the prices. Only that table is read, never a person's data. A setting staging has already stays, so that
 * another one can be tried there; --reseed takes them all again.
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { d1, databaseId, sh, STAGING } from "./d1";
import { settingsSql, type Setting } from "./staging";

// SITE_ENV=load: the empty one of a load test (scripts/load.ts)
const REAL = "nichedawn-accounts", DB = STAGING ? "nichedawn-accounts-staging" : process.env.SITE_ENV === "load" ? "nichedawn-accounts-load" : REAL;
const local = process.argv.includes("--local");
await mkdir(".wrangler", { recursive: true });
const cfg = resolve(".wrangler/accounts.jsonc");
await Bun.write(cfg, JSON.stringify({
  name: "nichedawn-accounts-db", compatibility_date: "2026-12-01",
  d1_databases: [{ binding: "ACCOUNTS", database_name: DB, migrations_dir: resolve("migrations/accounts"), ...(local ? {} : { database_id: await databaseId(DB) }) }],
}));
console.log(await sh(["bunx", "wrangler", "d1", "migrations", "apply", DB, "-c", cfg, ...(local ? ["--local", "--persist-to", resolve(".wrangler/state")] : ["--remote"])]));
if (STAGING && !local) {
  const rows = async <T>(name: string, command: string) => (JSON.parse(await d1(false, { command }, { binding: "ACCOUNTS", name }))[0]?.results ?? []) as T[];
  const real = await rows<Setting>(REAL, "SELECT key, value, at FROM settings");
  const had = new Set((await rows<Setting>(DB, "SELECT key FROM settings")).map((s) => s.key));
  const take = process.argv.includes("--reseed") ? real : real.filter((s) => !had.has(s.key));
  if (take.length) {
    const file = resolve(".wrangler/settings.sql");
    await Bun.write(file, settingsSql(take));
    await d1(false, { file }, { binding: "ACCOUNTS", name: DB });
  }
  console.log(`settings copied from the real site: ${take.map((s) => s.key).join(", ") || "none"}; kept as they are here: ${[...had].filter((k) => !take.some((s) => s.key === k)).join(", ") || "none"}`);
}
