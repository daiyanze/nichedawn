/**
 * Count the extensions made for each website into D1 (src/sitesmake.ts), for the page Sites. No requests to the store: it reads the manifests the
 * scan keeps in D1, a page at a time, and counts here, as on D1 it would hold up the site.
 *
 *   bun run sites [--day YYYY-MM-DD] [--local]
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { SITES } from "../src/config";
import { fewSites, readBoard, SITES_SCHEMA, coverageOf } from "../src/sites";
import { readSiteSet } from "../src/siteset";
import { askingPageSql, goneSites, goneSql, leftSql, MARKS_SQL, sitesSql, STORE_SIZE_SQL, tallySites, type Asking, type Left } from "../src/sitesmake";
import type { SiteSet } from "../src/me";
import type { Db } from "../src/items";
import { cli, d1, DB, STAGING } from "./d1";

/** `from`: the database the manifests are read from, when it is not the one written to. */
export async function countSites(day: string, local: boolean, from = DB): Promise<void> {
  const ask = async <T>(command: string, name = DB, binding = "DB") => (JSON.parse(await d1(local, { command }, { binding, name })) as { results?: T[] }[]).flatMap((r) => r.results ?? []);
  let set: SiteSet = SITES.first;
  try {
    const [row] = await ask<{ value: string }>("SELECT value FROM settings WHERE key = 'sites'", STAGING ? "nichedawn-accounts-staging" : "nichedawn-accounts", "ACCOUNTS");
    const saved = row && readSiteSet({ ...SITES.first, ...(JSON.parse(row.value) as SiteSet) });
    if (saved && typeof saved !== "string") set = saved;
  } catch {
    console.log("::warning::the conditions could not be read: counted by the first ones");
  }
  const since = new Date(Date.parse(day) - SITES.growDays * 864e5).toISOString().slice(0, 10), items: Asking[] = [];
  for (let after = ""; ; after = items.at(-1)!.id) {
    const page = await ask<Asking>(askingPageSql(after, since), from);
    items.push(...page);
    if (page.length < SITES.perPage) break;
  }
  const store = (await ask<{ n: number }>(STORE_SIZE_SQL, from))[0]?.n ?? 0;
  if (!items.length || !store) throw new Error("No manifest to count. Nothing was saved.");
  await ask(SITES_SCHEMA);
  const had = new Map((await ask<{ site: string; mark: string | null }>(MARKS_SQL)).map((r) => [r.site, r.mark])), tally = tallySites(items, set.wide), sql = sitesSql(tally, had, store, day);
  const gone = goneSites(await ask<Left>(leftSql(new Date(Date.parse(day) - SITES.goneDays * 864e5).toISOString().slice(0, 10)), from), tally.alias, set.wide);
  sql.push(...goneSql(gone));
  await mkdir(".wrangler", { recursive: true });
  const file = resolve(".wrangler/sites.sql");
  await Bun.write(file, sql.join("\n"));
  await d1(local, { file });
  const db = { prepare: (q: string) => ({ bind: () => ({ all: async <T>() => ({ results: await ask<T>(q) }) }) }) } as Db, board = await readBoard(db), { ready } = await coverageOf(db, set);
  console.log(`D1 ${local ? "(local) " : ""}${day}: ${items.length} of ${store} extensions read (${((items.length / store) * 100).toFixed(1)}%), ${tally.sites.size} sites, ${tally.alias.size} other addresses, ${gone.length} times one that left, ${board.length} sites on the list, ${fewSites(board, set).length} with few extensions${ready ? "" : " (not shown yet)"}`);
  console.log(`biggest: ${board.slice(0, 40).map((r) => `${r.site} ${r.n}`).join(", ")}`);
}

if (import.meta.main) {
  const { day, local } = cli();
  await countSites(day, local);
}
