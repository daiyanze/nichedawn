/**
 * Copy one day of scan results from DATA_DIR into the Cloudflare D1 database "nichedawn"
 * (the second copy, next to the data repository). Re-running a day replaces that day's rows.
 *
 *   bun run d1 [DATA_DIR] [--day YYYY-MM-DD] [--local]
 *
 * Remote needs CLOUDFLARE_API_TOKEN (with D1 Edit) and CLOUDFLARE_ACCOUNT_ID; the database is created on first use.
 * It also keeps the store-wide tables current: items (one row per extension: the day's new extensions and the ones the
 * rolling re-read got), items_gone (the ids that left the sitemap, with the day), and users.
 * Tables: days, judged, scores (status, 0–100 early score and tags of each term), users (an extension's user count, one row each time it changed), report, new_items, entrants, gaps, and extra_items, which this script only creates:
 * another job may fill it and `bun run extra` reads it (see SCHEMA below and src/extra.ts).
 */
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { RISING_SQL } from "../src/boards";
import { ITEMS_SCHEMA, MIN_COLS, TALLY_SQL, upsertSql } from "../src/backfill";
import { parseCsv } from "../src/csv";
import { REMOVED } from "../src/config";
import { countNames, namesPageSql, NAMES_PER_PAGE, nameCountsSql, NAME_TERMS_SCHEMA, recentSince, type NameCount, type Named } from "../src/namecounts";
import { REMOVED_FROM, REMOVED_SCHEMA } from "../src/removed";
import { today } from "../src/pipeline";
import type { DayData, Evidence, Extra } from "../src/types";
import type { DetailLine } from "../src/pipeline";

/** SITE_ENV=staging: the databases of the staging site (staging.jsonc) in place of the real ones. */
export const STAGING = process.env.SITE_ENV === "staging";
export const DB = STAGING ? "nichedawn-staging" : "nichedawn";

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, new INTEGER, gone INTEGER, ids INTEGER, fresh INTEGER,
  checked INTEGER, go INTEGER, watch INTEGER, skip INTEGER, top TEXT, prev TEXT, sweep_errors INTEGER, check_errors INTEGER, cats TEXT);
CREATE TABLE IF NOT EXISTS judged (day TEXT, term TEXT, verdict TEXT, score REAL, reasons TEXT, wave_days REAL, newest_days REAL,
  entrants INTEGER, leader TEXT, leader_pace REAL, best_follower_pace REAL, max_users_relevant INTEGER, n_10k_plus INTEGER,
  PRIMARY KEY (day, term));
CREATE TABLE IF NOT EXISTS report (day TEXT, term TEXT, relevant_on_page1 INTEGER, max_users_relevant INTEGER, n_10k_plus INTEGER,
  new_120d INTEGER, new_users_total INTEGER, new_max_users INTEGER, newest_age_days INTEGER, top_new_examples TEXT,
  PRIMARY KEY (day, term));
CREATE TABLE IF NOT EXISTS new_items (day TEXT, id TEXT, name TEXT, users INTEGER, rating REAL, ratings INTEGER,
  category TEXT, created TEXT, site TEXT, PRIMARY KEY (day, id));
CREATE TABLE IF NOT EXISTS entrants (day TEXT, term TEXT, rank INTEGER, name TEXT, users INTEGER, age_days INTEGER,
  PRIMARY KEY (day, term, rank));
CREATE TABLE IF NOT EXISTS gaps (day TEXT, kind TEXT, term TEXT, id TEXT, name TEXT, users INTEGER, days INTEGER,
  PRIMARY KEY (day, kind, term, id));
CREATE TABLE IF NOT EXISTS extra_items (day TEXT, term TEXT, source TEXT, items TEXT, PRIMARY KEY (day, term, source));
CREATE TABLE IF NOT EXISTS scores (day TEXT, term TEXT, status TEXT, early INTEGER, s_early INTEGER, s_growth INTEGER,
  s_followers INTEGER, tags TEXT, PRIMARY KEY (day, term));
CREATE TABLE IF NOT EXISTS users (id TEXT, day TEXT, users INTEGER, PRIMARY KEY (id, day));
CREATE TABLE IF NOT EXISTS users_in (id TEXT PRIMARY KEY, users INTEGER);
DROP TABLE IF EXISTS details_in;
CREATE TABLE details_in (id TEXT PRIMARY KEY, version TEXT, size TEXT, langs INTEGER, mv INTEGER, perms TEXT, hosts TEXT, optional TEXT,
  related TEXT, min_chrome TEXT, support TEXT, privacy TEXT, pub_name TEXT, rating REAL, ratings INTEGER, name TEXT, summary TEXT);
CREATE INDEX IF NOT EXISTS scores_term ON scores (term, day);
CREATE INDEX IF NOT EXISTS judged_term ON judged (term, day);
CREATE INDEX IF NOT EXISTS judged_leader ON judged (leader);
CREATE INDEX IF NOT EXISTS entrants_name ON entrants (name);
CREATE INDEX IF NOT EXISTS gaps_id ON gaps (id);
CREATE INDEX IF NOT EXISTS new_items_id ON new_items (id);
CREATE INDEX IF NOT EXISTS new_items_day ON new_items (day);
`;

export const lit = (v: unknown) =>
  v === null || v === undefined || v === "" ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replaceAll("'", "''")}'`;
const num = (v: string) => (v === "" || isNaN(Number(v)) ? v : Number(v));

/** Bytes of rows in one statement: D1 refuses a statement over 100,000 ("statement too long"), and one refused loses the whole day. */
export const STATEMENT_BYTES = 90_000;

/** Up to 50 rows a statement, and fewer when they are long. */
export function inserts(table: string, cols: string[], rows: unknown[][]) {
  const out: string[] = [];
  let part: string[] = [], bytes = 0;
  const flush = () => {
    if (part.length) out.push(`INSERT INTO ${table} (${cols.join(",")}) VALUES\n${part.join(",\n")};`);
    part = [];
    bytes = 0;
  };
  for (const r of rows) {
    const row = `(${r.map(lit).join(",")})`, n = Buffer.byteLength(row) + 2;
    if (part.length === 50 || bytes + n > STATEMENT_BYTES) flush();
    part.push(row);
    bytes += n;
  }
  flush();
  return out;
}

/** SQL that replaces one day's rows. */
export async function daySql(dataDir: string, day: string) {
  const R = join(dataDir, "runs", day);
  const d = JSON.parse(await Bun.file(join(R, "day.json")).text()) as DayData;
  const csvRows = async (f: string) => {
    const file = Bun.file(join(R, f));
    if (!(await file.exists())) return [];
    const [, ...rows] = parseCsv(await file.text());
    return rows.filter((r) => r.length > 1);
  };
  const m = d.meta;
  const sql = [SCHEMA];
  // users is not emptied for the day: the backfill's readings carry the day they were read, and are not in this day's files
  for (const t of ["days", "judged", "scores", "report", "new_items", "entrants", "gaps"]) sql.push(`DELETE FROM ${t} WHERE day = ${lit(day)};`);
  sql.push(...inserts("days", ["day", "new", "gone", "ids", "fresh", "checked", "go", "watch", "skip", "top", "prev", "sweep_errors", "check_errors", "cats"],
    [[day, m.new, m.gone, m.ids, m.fresh, m.checked, m.go, m.watch, m.skip, m.top, m.prev, m.sweepErrors, m.checkErrors, JSON.stringify(d.cats)]]));
  // judged.csv by its header: days judged before 2026-12-19 have no status, early or tags
  const judgedFile = Bun.file(join(R, "judged.csv"));
  const [head = [], ...judged] = (await judgedFile.exists()) ? parseCsv(await judgedFile.text()).filter((r) => r.length > 1) : [];
  const pick = (cols: string[]) => judged.map((r) => [day, ...cols.map((c) => num(r[head.indexOf(c)] ?? ""))]);
  const JUDGED = ["verdict", "score", "term", "reasons", "wave_days", "newest_days", "entrants", "leader", "leader_pace", "best_follower_pace", "max_users_relevant", "n_10k_plus"];
  sql.push(...inserts("judged", ["day", ...JUDGED], pick(JUDGED)));
  const SCORES = ["term", "status", "early", "s_early", "s_growth", "s_followers", "tags"];
  if (head.includes("status")) sql.push(...inserts("scores", ["day", ...SCORES], pick(SCORES)));
  sql.push(...inserts("report", ["day", "term", "relevant_on_page1", "max_users_relevant", "n_10k_plus", "new_120d", "new_users_total",
    "new_max_users", "newest_age_days", "top_new_examples"], (await csvRows("report.csv")).map((r) => [day, r[0], ...r.slice(1, 8).map(num), r[8]])));
  sql.push(...inserts("new_items", ["day", "id", "name", "users", "rating", "ratings", "category", "created", "site"],
    (await csvRows("new.csv")).map((r) => [day, r[0], r[1], num(r[2]), num(r[3]), num(r[4]), r[5], r[6], r[7]])));
  sql.push(...inserts("entrants", ["day", "term", "rank", "name", "users", "age_days"],
    Object.entries(d.entrants).flatMap(([t, es]) => es.map((e, i) => [day, t, i + 1, e.name, e.users, e.age]))));
  sql.push(...inserts("gaps", ["day", "kind", "term", "id", "name", "users", "days"],
    (d.gaps ?? []).map((g) => [day, g.kind, g.term || "-", g.id, g.name, g.users, g.days])));
  sql.push(...usersSql(day, await readUsers(dataDir, day)));
  // the store-wide tables: new extensions (new.csv has no update date, publisher or summary), then the re-read ones; icons: their addresses only
  sql.push(ITEMS_SCHEMA);
  // the details before the items below: a name or a summary is compared with the one kept in items, which those rows replace
  const detailsFile = Bun.file(join(R, "details.jsonl"));
  if (await detailsFile.exists()) sql.push(...detailsSql(day, parseDetails(await detailsFile.text())));
  const blank = (r: string[]) => [r[0], r[1], num(r[2]), num(r[3]), num(r[4]), r[5], r[6], "", r[7], "", "", day, r[8] ?? ""];
  sql.push(...upsertSql((await csvRows("new.csv")).map(blank)));
  sql.push(...upsertSql((await csvRows("refresh.csv")).filter((r) => r.length >= MIN_COLS).map((r) => r.map((v, i) => (i >= 2 && i <= 4 ? num(v) : v)))));
  const goneFile = Bun.file(join(R, "gone.txt"));
  const gone = (await goneFile.exists()) ? (await goneFile.text()).split("\n").filter((i) => /^[a-p]{32}$/.test(i)) : [];
  for (let i = 0; i < gone.length; i += 200) sql.push(`INSERT OR REPLACE INTO items_gone (id, day) VALUES ${gone.slice(i, i + 200).map((g) => `('${g}',${lit(day)})`).join(",")};`);
  // the table is asked here, not the list the scan began with: one may have been taken out since
  sql.push(REMOVED_SCHEMA, ...REMOVED_FROM.map((t) => `DELETE FROM ${t} WHERE id IN (SELECT id FROM removed);`), ...removedSql(REMOVED),
    // the tables that name an extension without its id: by its name, as the scan cuts it
    `DELETE FROM entrants WHERE name IN (SELECT substr(name, 1, 80) FROM removed WHERE name <> '');`,
    `UPDATE judged SET leader = '' WHERE EXISTS (SELECT 1 FROM removed r WHERE r.name <> '' AND instr(judged.leader, substr(r.name, 1, 50) || ' (') = 1);`,
    // last: the store counted as it now is
    TALLY_SQL, RISING_SQL);
  return sql.join("\n");
}

/** runs/<day>/details.jsonl as lines; a line that does not parse or has no id is skipped. */
export function parseDetails(text: string): DetailLine[] {
  const out: DetailLine[] = [];
  for (const l of text.split("\n")) {
    if (!l) continue;
    try {
      const x = JSON.parse(l) as DetailLine;
      if (x && typeof x.id === "string" && /^[a-p]{32}$/.test(x.id)) out.push(x);
    } catch {
      /* skip */
    }
  }
  return out;
}

/** A list as JSON, cut where it gets so long that the four of one extension would not fit in a statement: a manifest may name any number of sites. */
const LIST_BYTES = 18_000;
function list(a: unknown) {
  if (!Array.isArray(a)) return null;
  let bytes = 2;
  const over = a.findIndex((x) => (bytes += Buffer.byteLength(lit(JSON.stringify(x))) + 1) > LIST_BYTES);
  return JSON.stringify(over < 0 ? a : a.slice(0, over));
}

/**
 * SQL that keeps the day's detail pages: details (the latest of each extension), changes (a row when the version, the
 * permissions, the sites or the publisher's name differ from the details kept from an earlier day, or the name or the summary from the one
 * in items) and ratings (a row when the number of
 * ratings differs from the last one kept), and iap (whether the page says it offers in-app purchases; no row: not read since that is kept). Running a day again changes nothing more: the comparisons are with earlier days.
 */
export function detailsSql(day: string, lines: DetailLine[]): string[] {
  const d = lit(day);
  const COLS = ["id", "version", "size", "langs", "mv", "perms", "hosts", "optional", "related", "min_chrome", "support", "privacy", "pub_name"];
  const kept = COLS.slice(1).map((c) => `${c}=excluded.${c}`).join(", ");
  const changed = (kind: string, col: string) =>
    `INSERT OR REPLACE INTO changes (id, day, kind, before, after) SELECT i.id, ${d}, '${kind}', k.${col}, i.${col} FROM details_in i JOIN details k ON k.id = i.id
  WHERE k.read < ${d} AND i.${col} IS NOT NULL AND k.${col} IS NOT NULL AND i.${col} <> k.${col};`;
  // items has had the name and the summary of the whole store since the backfill, so the first day already has something to compare with
  const renamed = (col: "name" | "summary") =>
    `INSERT OR REPLACE INTO changes (id, day, kind, before, after) SELECT i.id, ${d}, '${col}', k.${col}, i.${col} FROM details_in i JOIN items k ON k.id = i.id
  WHERE k.read <= ${d} AND trim(i.${col}) <> trim(k.${col}) AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.id = i.id AND c.kind = '${col}' AND c.day > ${d});`;
  return [
    "DELETE FROM details_in;",
    ...inserts("details_in", [...COLS, "rating", "ratings", "name", "summary"], lines.map((x) => [x.id, x.version, x.size, x.langs, x.mv, list(x.perms), list(x.hosts), list(x.optional),
      list(x.related), x.minChrome, x.support, x.privacy, x.pubName, x.rating, x.ratings, x.name, x.summary])),
    changed("version", "version"), changed("perms", "perms"), changed("hosts", "hosts"), changed("publisher", "pub_name"),
    `INSERT OR REPLACE INTO ratings (id, day, rating, ratings) SELECT i.id, ${d}, i.rating, i.ratings FROM details_in i
  WHERE i.ratings IS NOT NULL AND i.ratings IS NOT (SELECT r.ratings FROM ratings r WHERE r.id = i.id AND r.day < ${d} ORDER BY r.day DESC LIMIT 1);`,
    renamed("name"), renamed("summary"),
    // kept at once: one read for a term or a list gets no other row in items, and would be found changed again every day
    `UPDATE items SET name = coalesce(i.name, items.name), summary = coalesce(i.summary, items.summary) FROM details_in i
  WHERE i.id = items.id AND items.read <= ${d} AND (i.name <> items.name OR i.summary IS NOT items.summary);`,
    `INSERT INTO details (${COLS.join(",")}, read) SELECT ${COLS.join(",")}, ${d} FROM details_in WHERE true
  ON CONFLICT (id) DO UPDATE SET ${kept}, read=excluded.read WHERE excluded.read >= details.read;`,
    ...inserts("iap", ["id", "iap", "read"], lines.filter((x) => typeof x.iap === "boolean").map((x) => [x.id, x.iap ? 1 : 0, day]))
      .map((s) => s.replace(/;$/, "\n  ON CONFLICT (id) DO UPDATE SET iap=excluded.iap, read=excluded.read WHERE excluded.read >= iap.read;")),
    "DELETE FROM details_in;",
  ];
}

/** SQL that deletes every row about the extensions of config.REMOVED. */
export function removedSql(ids: string[]): string[] {
  const list = ids.filter((i) => /^[a-p]{32}$/.test(i)).map((i) => `'${i}'`).join(",");
  return list ? REMOVED_FROM.map((t) => `DELETE FROM ${t} WHERE id IN (${list});`) : [];
}

/** Every user count the scan read that day: new extensions, the extensions counted for a term, those on the Wins page and on people's own lists, and the extra source's. */
export async function readUsers(dataDir: string, day: string): Promise<Map<string, number>> {
  const seen = new Map<string, number>();
  const add = (id: unknown, users: unknown) => {
    if (typeof id === "string" && /^[a-p]{32}$/.test(id) && typeof users === "number" && Number.isFinite(users)) seen.set(id, Math.round(users));
  };
  const json = async <T>(f: string) => ((await Bun.file(f).exists()) ? (JSON.parse(await Bun.file(f).text()) as T) : null);
  const newFile = Bun.file(join(dataDir, "runs", day, "new.csv"));
  if (await newFile.exists()) for (const r of parseCsv(await newFile.text()).slice(1)) if (r[2] !== "" && r[2] !== undefined) add(r[0], Number(r[2]));
  const refreshFile = Bun.file(join(dataDir, "runs", day, "refresh.csv"));
  if (await refreshFile.exists()) for (const r of parseCsv(await refreshFile.text()).slice(1)) if (r[2] !== "" && r[2] !== undefined) add(r[0], Number(r[2]));
  for (const list of Object.values((await json<Extra>(join(dataDir, "extra", `${day}.json`))) ?? {})) for (const it of list) add(it.id, it.users);
  for (const it of Object.values((await json<Evidence>(join(dataDir, "runs", day, "evidence.json")))?.items ?? {})) add(it.id, it.users);
  for (const f of ["wins.json", "mine.json"]) for (const [id, users] of Object.entries((await json<Record<string, number | null>>(join(dataDir, "runs", day, f))) ?? {})) add(id, users);
  return seen;
}

/**
 * SQL that keeps the day's user counts, one row per extension only when the count differs from the last one kept
 * (most counts do not move from one day to the next, and a row per extension per day would fill the database in a year).
 * Running a day again replaces the rows of the extensions it read and leaves the day's other rows alone.
 */
export function usersSql(day: string, seen: Map<string, number>): string[] {
  const d = lit(day);
  return [
    "DELETE FROM users_in;",
    ...inserts("users_in", ["id", "users"], [...seen]),
    `INSERT OR REPLACE INTO users (id, day, users) SELECT i.id, ${d}, i.users FROM users_in i
  WHERE i.users IS NOT (SELECT u.users FROM users u WHERE u.id = i.id AND u.day < ${d} ORDER BY u.day DESC LIMIT 1);`,
    "DELETE FROM users_in;",
  ];
}

export async function sh(cmd: string[]) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const said: string[] = [], decoder = new TextDecoder();
  const [out] = await Promise.all([new Response(p.stdout).text(), (async () => {
    for await (const chunk of p.stderr) { process.stderr.write(chunk); said.push(decoder.decode(chunk, { stream: true })); }
  })()]);
  if ((await p.exited) !== 0) throw new Error(`${cmd.join(" ")} failed:\n${said.join("")}\n${out}`);
  return out;
}

/** The line of a failed command that says why, without colours. */
export const reason = (e: unknown) => {
  const lines = String((e as Error)?.message ?? e).replace(/\x1b\[[\d;]*m/g, "").split("\n");
  return (lines.find((l) => /\[ERROR\]|SQLITE_|^Error:/.test(l)) ?? lines[0]).replace(/^.*?\[ERROR\]\s*/, "").trim().replace(/\.$/, "").slice(0, 200);
};
/** Whether the same command would fail the same way again: D1 refused what it was given, or the key. */
export const isFinal = (e: unknown) => /SQLITE_(TOOBIG|ERROR|CONSTRAINT|MISMATCH|RANGE|AUTH|FULL)|statement too long|syntax error|no such (table|column)|Authentication error|not authorized/i.test(String((e as Error)?.message ?? e));

/** Runs something that can be run twice, again after a wait when it failed for a passing reason (D1 is busy with another import, the network). */
export async function again<T>(run: () => Promise<T>, waits = [20_000, 60_000, 180_000], sleep = Bun.sleep): Promise<T> {
  for (let k = 0; ; k++) {
    try {
      return await run();
    } catch (e) {
      if (isFinal(e) || k >= waits.length) throw e;
      console.log(`::warning::${reason(e)}. Trying again in ${waits[k] / 1000} seconds`);
      await sleep(waits[k]);
    }
  }
}

/** The id of a D1 database by its name; the database is created when there is none. */
export async function databaseId(name = DB) {
  const find = async () => (JSON.parse(await sh(["bunx", "wrangler", "d1", "list", "--json"])) as { name: string; uuid: string }[]).find((x) => x.name === name)?.uuid;
  let id = await find();
  if (!id) {
    console.log(`creating D1 database ${name}`);
    await sh(["bunx", "wrangler", "d1", "create", name]);
    id = await find();
  }
  if (!id) throw new Error(`D1 database ${name} not found`);
  return id;
}

/** `wrangler d1 execute` on the database, local or remote; give a SQL file or one command. */
export async function d1(local: boolean, what: { file: string } | { command: string }, db = { binding: "DB", name: DB }) {
  await mkdir(".wrangler", { recursive: true });
  // local: no id (the database is then found by its binding, as wrangler.jsonc names it) and the state folder of `wrangler dev`, so `bun run dev` serves the pages from the same local database
  const cfg = resolve(".wrangler/d1.jsonc");
  await Bun.write(cfg, JSON.stringify({ name: "nichedawn-d1", compatibility_date: "2026-12-01", d1_databases: [{ binding: db.binding, database_name: db.name, ...(local ? {} : { database_id: await databaseId(db.name) }) }] }));
  const base = ["bunx", "wrangler", "d1", "execute", db.name, "-c", cfg, ...(local ? ["--local", "--persist-to", resolve(".wrangler/state")] : ["--remote"])];
  return "file" in what ? sh([...base, "--file", what.file, "-y"]) : sh([...base, "--json", "--command", what.command]);
}

/** Counts the terms in the names of all extensions in D1 (src/namecounts.ts), after the items are in. */
export async function countTerms(local: boolean): Promise<void> {
  const rows = async <T>(command: string) => (JSON.parse(await d1(local, { command })) as { results?: T[] }[]).flatMap((r) => r.results ?? []);
  const items: Named[] = [];
  for (let after = ""; ; after = items.at(-1)!.id) {
    const page = await rows<Named>(namesPageSql(after));
    items.push(...page);
    if (page.length < NAMES_PER_PAGE) break;
  }
  await rows(NAME_TERMS_SCHEMA);
  const had = new Map((await rows<NameCount & { term: string }>("SELECT term, names, recent FROM name_terms")).map((r) => [r.term, { names: r.names, recent: r.recent }]));
  const file = resolve(".wrangler/name-terms.sql"), counts = countNames(items, recentSince());
  await Bun.write(file, nameCountsSql(counts, had));
  await d1(local, { file });
  console.log(`D1 ${local ? "(local) " : ""}terms in names: ${counts.size} in two of ${items.length} names or more`);
}

export const cli = () => {
  const args: string[] = process.argv.slice(2);
  const di = args.indexOf("--day");
  return { day: di >= 0 ? args[di + 1] : today(), local: args.includes("--local"),
    data: args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--day") ?? "data" };
};

/** Copies one day from the data folder into D1. A day can be copied again. After an earlier one was copied late, the later ones are copied again too (scripts/fill.ts). */
export async function saveDay(data: string, day: string, local: boolean): Promise<void> {
  await mkdir(".wrangler", { recursive: true });
  const file = resolve(`.wrangler/d1-${day}.sql`);
  await Bun.write(file, await daySql(data, day));
  await again(() => d1(local, { file }));
  // the day is saved by now: without a new count the pages show yesterday's
  await countTerms(local).catch((e) => console.log(`::warning::the terms in the names were not counted: ${String(e).slice(0, 300)}`));
  const check = await again(() => d1(local, { command:
    `SELECT (SELECT count(*) FROM judged WHERE day='${day}') AS judged, (SELECT count(*) FROM new_items WHERE day='${day}') AS new_items, (SELECT count(*) FROM scores WHERE day='${day}') AS scores, (SELECT count(*) FROM users WHERE day='${day}') AS users, (SELECT count(*) FROM days) AS days` }));
  console.log(`D1 ${local ? "(local)" : ""} ${day}:`, JSON.stringify(JSON.parse(check)[0]?.results?.[0] ?? check));
}

if (import.meta.main) {
  const { day, local, data } = cli();
  try {
    await saveDay(data, day, local);
  } catch (e) {
    // for the admin pages and the Worker's alarm (src/watch.ts)
    await (await import("./ran")).leave({ error: `Not saved to the database: ${reason(e)}` });
    throw e;
  }
}
