/**
 * The accounts database (src/auth.ts): made when it is not there, then every file of migrations/accounts that it has not
 * run yet. The deploy runs this before the Worker goes up, so new code never meets old tables. A migration only ever
 * adds: change a file that has run and nothing happens, so write the next one instead.
 *
 *   bun run accounts [--local]     --local: the database of `wrangler dev`
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { databaseId, sh, STAGING } from "./d1";

const DB = STAGING ? "nichedawn-accounts-staging" : "nichedawn-accounts";
const local = process.argv.includes("--local");
await mkdir(".wrangler", { recursive: true });
const cfg = resolve(".wrangler/accounts.jsonc");
await Bun.write(cfg, JSON.stringify({
  name: "nichedawn-accounts-db", compatibility_date: "2026-12-01",
  d1_databases: [{ binding: "ACCOUNTS", database_name: DB, migrations_dir: resolve("migrations/accounts"), ...(local ? {} : { database_id: await databaseId(DB) }) }],
}));
console.log(await sh(["bunx", "wrangler", "d1", "migrations", "apply", DB, "-c", cfg, ...(local ? ["--local", "--persist-to", resolve(".wrangler/state")] : ["--remote"])]));
