/**
 * Read every Firefox extension from Mozilla's add-ons API into D1 (store_items), then note, for each term of the
 * latest Chrome scan, what Firefox has under the same words (term_stores). See src/amo.ts and src/stores.ts.
 *
 *   bun run firefox [--day YYYY-MM-DD] [--local] [--terms-only]
 *
 * Remote needs CLOUDFLARE_API_TOKEN (with D1 Edit) and CLOUDFLARE_ACCOUNT_ID. It fails, before it changes anything,
 * when the API answered too few extensions or too many pages went missing.
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { amoPages, readAll } from "../src/amo";
import { AMO, PORT } from "../src/config";
import { STORE_NAMES_SQL } from "../src/naming";
import { today } from "../src/pipeline";
import { itemsPageSql, staleSql, storeItemsSql, termStoresSql, type MatchItem, type TermIn } from "../src/stores";
import { cli, d1 } from "./d1";
import { matchTerms } from "./match";
import { leave } from "./ran";

const { day, local } = cli();
const plus = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const rows = <T>(out: string) => (JSON.parse(out) as { results?: T[] }[]).flatMap((r) => r.results ?? []);

await mkdir(".wrangler", { recursive: true });
// --terms-only: compare the terms again with the extensions already in D1 (after a change of the rules), reading nothing
const termsOnly = process.argv.includes("--terms-only");
let count = 0;
if (!termsOnly) {
  const t0 = Date.now();
  const read = await readAll(amoPages(), AMO.firstDay, plus(today(), 2), { log: console.log });
  const mins = ((Date.now() - t0) / 60000).toFixed(1);
  console.log(`firefox: ${read.items.size} extensions read of ${read.counted} counted, ${read.requests} requests, ${read.errors} failed, ${mins} minutes`);
  if (read.counted < AMO.minItems || read.items.size < read.counted * AMO.minReadShare) {
    await leave({ error: `Read ${read.items.size} of ${read.counted} Firefox extensions, nothing was saved` });
    console.log(`::error::The Firefox read is incomplete (${read.items.size} of ${read.counted}; at least ${AMO.minItems} expected). Nothing was saved.`);
    process.exit(1);
  }
  count = read.items.size;
  const files = storeItemsSql("firefox", read.items.values(), day);
  for (const [i, sql] of files.entries()) {
    const file = resolve(`.wrangler/firefox-${i}.sql`);
    await Bun.write(file, sql);
    await d1(local, { file });
  }
  await d1(local, { command: staleSql("firefox", plus(day, -AMO.staleDays)) });
  await d1(local, { command: STORE_NAMES_SQL }); // for the name check
} else count = rows<{ n: number }>(await d1(local, { command: "SELECT count(*) AS n FROM store_items WHERE store = 'firefox'" }))[0]?.n ?? 0;

// the terms of the latest Chrome scan in D1; none yet (a fresh database) leaves term_stores alone
let terms: TermIn[] = [];
try {
  terms = rows<TermIn>(await d1(local, { command: "SELECT term, verdict, max_users_relevant AS chrome_users FROM judged WHERE day = (SELECT max(day) FROM judged)" }));
} catch (e) {
  console.log(`no judged terms to compare: ${String((e as Error).message).slice(0, 200)}`);
}
// the extensions come back from D1 page by page, and the matching runs here (scripts/match.ts)
const items: MatchItem[] = [];
for (let page: MatchItem[] = [], after = ""; terms.length; after = page.at(-1)?.id ?? "") {
  page = rows<MatchItem>(await d1(local, { command: itemsPageSql("firefox", after) }));
  items.push(...page);
  if (page.length < PORT.itemsPerPage) break;
}
if (terms.length && items.length < count) throw new Error(`D1 gave ${items.length} Firefox extensions back, at least ${count} expected`);
const matches = matchTerms("firefox", items, terms.map((t) => t.term));
const file = resolve(".wrangler/firefox-terms.sql");
await Bun.write(file, termStoresSql("firefox", day, terms, matches));
await d1(local, { file });
const open = rows<{ n: number }>(await d1(local, { command: `SELECT count(*) AS n FROM term_stores WHERE day = '${day}' AND store = 'firefox' AND open = 1` }))[0]?.n;
console.log(`D1 ${local ? "(local) " : ""}${day}: ${count} Firefox extensions, ${terms.length} terms compared, ${matches.length} with a match, ${open ?? "?"} open`);
await leave({ facts: { day, read: count, checked: terms.length, open } });
