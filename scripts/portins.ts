/**
 * Work out which extensions people use on Firefox while Chrome has none like them (src/portins.ts) into D1 (port_ins).
 *
 *   bun run portins [--day YYYY-MM-DD] [--local]
 *
 * About 60 requests to Mozilla's add-ons API, for the extensions with 1,000 users or more, and the Chrome extensions from D1. The
 * comparing is done here: on D1 it would hold up the site. Nothing is changed when either side comes back too small.
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { amoItem, amoPages } from "../src/amo";
import { PORT_IN } from "../src/config";
import { chromePageSql, portIns, portInsSql, type ChromeItem, type FirefoxItem } from "../src/portins";
import { cli, d1 } from "./d1";

/** Every Firefox extension with PORT_IN.minUsers users or more. */
export async function bigOnFirefox(page = amoPages(fetch, undefined, `sort=users&users__gte=${PORT_IN.minUsers}`)): Promise<FirefoxItem[]> {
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

export async function savePortIns(day: string, local: boolean): Promise<void> {
  const firefox = await bigOnFirefox(), chrome: ChromeItem[] = [];
  for (let page: ChromeItem[] = [], after = ""; ; after = page.at(-1)!.id) {
    page = (JSON.parse(await d1(local, { command: chromePageSql(after) })) as { results?: ChromeItem[] }[]).flatMap((r) => r.results ?? []);
    chrome.push(...page);
    if (page.length < PORT_IN.perPage) break;
  }
  if (firefox.length < PORT_IN.minFirefox || chrome.length < PORT_IN.minChrome)
    throw new Error(`Only ${firefox.length} Firefox and ${chrome.length} Chrome extensions to compare. Nothing was saved.`);
  const rows = portIns(firefox, chrome);
  await mkdir(".wrangler", { recursive: true });
  const file = resolve(".wrangler/port-ins.sql");
  await Bun.write(file, portInsSql(day, rows));
  await d1(local, { file });
  console.log(`D1 ${local ? "(local) " : ""}${day}: ${firefox.length} Firefox extensions compared with ${chrome.length} on Chrome, ${rows.length} have nothing like them there`);
}

if (import.meta.main) {
  const { day, local } = cli();
  await savePortIns(day, local);
}
