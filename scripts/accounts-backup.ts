/**
 * Copies the accounts database (people, orders, subscriptions) into the backup bucket, and puts a copy back into a new database to see that it works.
 *
 *   bun run accounts:backup            export it, load the copy into SQLite here, and upload it only if that worked
 *   bun run accounts:backup --drill    the newest copy in the bucket into a D1 database of its own, counted and deleted again
 *
 * SITE_ENV=staging takes the staging site's accounts instead, into another folder. The log of a run is public: nothing from the
 * database is printed but how many rows a table has, and no address of a file.
 *
 * The bucket deletes a copy before it is 30 days old. The privacy policy says that nothing of a deleted account is left in a copy
 * after 30 days, so nothing is uploaded until that rule is there.
 */
import { Database } from "bun:sqlite";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { tokyoDay } from "../src/watch";
import { databaseId, reason, STAGING } from "./d1";

const NAME = STAGING ? "nichedawn-accounts-staging" : "nichedawn-accounts", FOLDER = STAGING ? "accounts-staging" : "accounts", DRILL = `${NAME}-drill`;
const BUCKET = process.env.BUCKET || "nichedawn-backup", KEEP_DAYS = 29;
/** Without these a copy is of no use. */
export const NEEDED = ["user", "account", "token", "settings", "pro_orders", "pro_subs", "credit_orders", "credit_spends", "d1_migrations"];

export type Counts = Record<string, number>;
/** How many rows each table of a copy has, from putting it back into an empty SQLite. Throws when it does not go in whole, or a table is missing. */
export function restore(sql: string): Counts {
  const db = new Database(":memory:");
  try {
    db.exec(sql);
    if (db.query("PRAGMA foreign_key_check").all().length) throw new Error("the copy has rows that point to nothing");
    const names = db.query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all().map((t) => t.name);
    const lost = NEEDED.filter((n) => !names.includes(n));
    if (lost.length) throw new Error(`the copy lacks ${lost.join(", ")}`);
    return Object.fromEntries(names.map((n) => [n, db.query<{ n: number }, []>(`SELECT count(*) AS n FROM "${n}"`).get()!.n]));
  } finally {
    db.close();
  }
}

/** What went wrong, without addresses of files or people, or values out of the database. */
export const harmless = (s: string) => s.replace(/https?:\/\/\S+/g, "…").replace(/\S+@\S+/g, "…").replace(/'[^']*'|"[^"]*"/g, "…");

/** Runs wrangler and prints nothing of it: it prints a link to an export. */
async function wrangler(...args: string[]): Promise<string> {
  const p = Bun.spawn(["bunx", "wrangler", ...args], { stdout: "pipe", stderr: "pipe" }), [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  if ((await p.exited) !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(" ")}: ${harmless(reason(`${err}\n${out}`))}`);
  return out;
}

/** A settings file that names one database, as wrangler wants one. */
async function named(name: string): Promise<string> {
  const cfg = resolve(".wrangler/accounts-backup.jsonc");
  await Bun.write(cfg, JSON.stringify({ name: "nichedawn-accounts-backup", compatibility_date: "2026-12-01", d1_databases: [{ binding: "ACCOUNTS", database_name: name, database_id: await databaseId(name) }] }));
  return cfg;
}

/** The rule that deletes the copies in time. */
async function rule() {
  const id = `${FOLDER}-${KEEP_DAYS}`, has = async () => (await wrangler("r2", "bucket", "lifecycle", "list", BUCKET)).includes(id);
  if (await has()) return;
  await wrangler("r2", "bucket", "lifecycle", "add", BUCKET, id, `${FOLDER}/`, "--expire-days", String(KEEP_DAYS), "--force");
  if (!(await has())) throw new Error(`the bucket has no rule that deletes ${FOLDER}/ after ${KEEP_DAYS} days`);
}

const said = (c: Counts) => NEEDED.map((n) => `${n} ${c[n]}`).join(", ");
const object = (day: string) => `${BUCKET}/${FOLDER}/${day}.sql.gz`;

async function backup() {
  await rule();
  const file = resolve(".wrangler/accounts.sql"), zip = `${file}.gz`;
  try {
    await wrangler("d1", "export", NAME, "--remote", "-c", await named(NAME), "--output", file);
    const sql = await Bun.file(file).text(), counts = restore(sql), day = tokyoDay(Date.now());
    if (!STAGING && !counts.user) throw new Error("the copy has no people in it");
    const packed = Bun.gzipSync(new TextEncoder().encode(sql));
    await Bun.write(zip, packed);
    await wrangler("r2", "object", "put", object(day), "--file", zip, "--remote");
    console.log(`Put back here without a fault, then uploaded: ${FOLDER}/${day}.sql.gz, ${packed.byteLength} bytes (${said(counts)})`);
  } finally {
    await rm(file, { force: true });
    await rm(zip, { force: true });
  }
}

/** The newest copy of the last week. */
async function newest(zip: string): Promise<string> {
  for (let back = 0; back < 7; back++) {
    const day = tokyoDay(Date.now() - back * 86400_000);
    try { await wrangler("r2", "object", "get", object(day), "--file", zip, "--remote"); return day; } catch { /* the day before */ }
  }
  throw new Error("no copy of the last 7 days in the bucket");
}

async function drill() {
  const file = resolve(".wrangler/accounts-drill.sql"), zip = `${file}.gz`, began = Date.now();
  try {
    const day = await newest(zip), sql = new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await Bun.file(zip).arrayBuffer()))), want = restore(sql);
    await Bun.write(file, sql);
    // one that a run cut off left behind would be in the way
    await wrangler("d1", "delete", DRILL, "-y").catch(() => {});
    const cfg = await named(DRILL);
    await wrangler("d1", "execute", DRILL, "--remote", "-c", cfg, "--file", file, "-y");
    const rows = JSON.parse(await wrangler("d1", "execute", DRILL, "--remote", "-c", cfg, "--json", "--command", Object.keys(want).map((n) => `SELECT count(*) AS n FROM "${n}"`).join("; "))) as { results: { n: number }[] }[];
    const wrong = Object.keys(want).filter((n, i) => rows[i]?.results[0]?.n !== want[n]);
    if (wrong.length) throw new Error(`these tables came back with another number of rows: ${wrong.join(", ")}`);
    console.log(`The copy of ${day} is whole again in a new D1 database after ${Math.round((Date.now() - began) / 1000)} seconds: ${Object.keys(want).length} tables, every row (${said(want)})`);
  } finally {
    await rm(file, { force: true });
    await rm(zip, { force: true });
    await wrangler("d1", "delete", DRILL, "-y").catch((e) => { console.log(`::error::${DRILL} is still there and holds a copy of the accounts: delete it in the Cloudflare dashboard. ${(e as Error).message}`); process.exitCode = 1; });
  }
}

if (import.meta.main) {
  await mkdir(".wrangler", { recursive: true });
  try {
    await (process.argv.includes("--drill") ? drill() : backup());
  } catch (e) {
    console.log(`::error::${harmless(String((e as Error)?.message ?? e))}`);
    process.exitCode = 1;
  }
}
