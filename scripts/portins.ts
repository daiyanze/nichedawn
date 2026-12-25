/**
 * Note what Chrome has next to the extensions people use on Firefox (src/portins.ts) into D1 (port_items), for the list of what is missing there.
 *
 *   bun run portins [--day YYYY-MM-DD] [--local]
 *
 * About 90 requests to Mozilla's add-ons API, for the extensions with PORT_SET.floor.users users or more, and the Chrome extensions from D1. The
 * comparing is done here: on D1 it would hold up the site. Nothing is changed when either side comes back too small.
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { amoItem, amoPages } from "../src/amo";
import { PORT_IN, PORT_SET } from "../src/config";
import { chromePageSql, portIns, portItems, portItemsSql, type ChromeItem, type FirefoxItem } from "../src/portins";
import { loadSummaries } from "../src/full";
import { knownItems, parseSnapshot } from "../src/pipeline";
import { DirStore } from "../src/store";
import type { CatalogItem } from "../src/types";
import { cli, d1 } from "./d1";

/** Every Firefox extension with PORT_SET.floor.users users or more. */
export async function bigOnFirefox(page = amoPages(fetch, undefined, `sort=users&users__gte=${PORT_SET.floor.users}`)): Promise<FirefoxItem[]> {
  const out = new Map<string, FirefoxItem>();
  for (let n = 1, pages = 1; n <= pages; n++) {
    const p = await page("", "", n);
    if (!p) throw new Error(`Page ${n} of the big Firefox extensions could not be read. Nothing was saved.`);
    pages = Math.max(pages, p.page_count);
    for (const r of p.results) {
      const x = amoItem(r);
      if (x) out.set(x.id, { ...x, name: plain(x.name), summary: plain(x.summary), users: x.users ?? 0, perms: r.current_version?.file?.permissions ?? [] });
    }
  }
  return [...out.values()];
}
/** Mozilla writes "&" in a text as "&amp;". */
const plain = (s: string) => s.replace(/&(lt|gt|quot|#39|amp);/g, (_, e: string) => ({ lt: "<", gt: ">", quot: '"', "#39": "'", amp: "&" })[e]!).replace(/\s+/g, " ");

/** The Chrome extensions to compare with, out of D1. */
async function chromeInD1(local: boolean): Promise<ChromeItem[]> {
  const chrome: ChromeItem[] = [];
  for (let page: ChromeItem[] = [], after = ""; ; after = page.at(-1)!.id) {
    page = (JSON.parse(await d1(local, { command: chromePageSql(after) })) as { results?: ChromeItem[] }[]).flatMap((r) => r.results ?? []);
    chrome.push(...page);
    if (page.length < PORT_IN.perPage) break;
  }
  return chrome;
}

/** The same out of the data repository, for the staging site: its copy of the database can lack most of the store. */
export async function chromeInData(dir: string): Promise<ChromeItem[]> {
  const st = new DirStore(dir), catalog = new Map(Object.entries(JSON.parse((await st.getText("catalog/items.json")) ?? "{}") as Record<string, CatalogItem>));
  const snap = parseSnapshot((await st.getText(`snap/${((await st.getText("snap/LATEST")) ?? "").trim()}.txt`)) ?? ""), sums = new Map(await loadSummaries(st));
  return [...(await knownItems(st, catalog)).values()].filter((x) => snap.has(x.id) && (x.users ?? 0) >= PORT_SET.floor.chrome)
    .map((x) => ({ id: x.id, name: x.name, users: x.users ?? 0, site: x.site, summary: (sums.get(x.id) ?? "").slice(0, PORT_IN.summary) }));
}

export async function savePortIns(day: string, local: boolean, read = () => chromeInD1(local)): Promise<void> {
  const chrome = await read(), firefox = await bigOnFirefox();
  if (firefox.length < PORT_IN.minFirefox || chrome.length < PORT_IN.minChrome)
    throw new Error(`Only ${firefox.length} Firefox and ${chrome.length} Chrome extensions to compare. Nothing was saved.`);
  const items = portItems(firefox, chrome);
  await mkdir(".wrangler", { recursive: true });
  const file = resolve(".wrangler/port-items.sql");
  await Bun.write(file, portItemsSql(day, items));
  await d1(local, { file });
  console.log(`D1 ${local ? "(local) " : ""}${day}: ${firefox.length} Firefox extensions compared with ${chrome.length} on Chrome, ${items.length} kept, ${portIns(items).length} have nothing like them there by the first conditions`);
}

if (import.meta.main) {
  const { day, local } = cli();
  await savePortIns(day, local);
}
