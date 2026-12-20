/**
 * Read the detail page of every extension in the store once, on your own machine.
 *
 *   bun run backfill [OUT_DIR] [--limit N] [--connections N]      (OUT_DIR defaults to ./backfill)
 *
 * It reads the sitemap for the list of ids (kept in OUT_DIR/ids.txt), then one detail page per id as
 * USER_AGENT, SCAN.connections (4) at a time. Each page read is one line in OUT_DIR/items.jsonl. An id
 * the store no longer has (404), or lists in the sitemap but shows no listing for, goes to
 * OUT_DIR/gone.txt. Stop it whenever you like (Ctrl-C): the next run skips what those two files hold
 * and goes on. Pages that failed are tried again on the next run; after 40 failures in a row it stops,
 * since that is the store refusing us and not single bad pages.
 * When it says "all read", run `bun run backfill:import`.
 */
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { SCAN, USER_AGENT } from "../src/config";
import { parseItems, shardEntries, shardUrls } from "../src/cws";
import { parseReads, type Read } from "../src/backfill";
import { today } from "../src/pipeline";

const args: string[] = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? Number(args[i + 1]) : NaN; };
const out = args.find((a, i) => !a.startsWith("--") && !["--limit", "--connections"].includes(args[i - 1])) ?? "backfill";
const limit = opt("--limit") || Infinity;
const connections = opt("--connections") || SCAN.connections;
const base = process.env.CWS_BASE ?? SCAN.storeBase;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const text = async (f: string) => ((await Bun.file(f).exists()) ? Bun.file(f).text() : "");

/** A page, or null for a 404. Waits as long as the store asks on 429/503; three tries. */
async function page(url: string): Promise<string | null> {
  let last: unknown;
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en-US" } });
      if (r.status === 404) return null;
      if (r.ok) return await r.text();
      last = new Error(`HTTP ${r.status}`);
      const wait = r.status === 429 || r.status === 503 ? Math.min(Number(r.headers.get("Retry-After")) || 60, 600) : 5;
      await sleep(wait * 1000);
    } catch (e) {
      last = e;
      await sleep(5000);
    }
  }
  throw last;
}

await mkdir(out, { recursive: true });
const idsFile = join(out, "ids.txt"), itemsFile = join(out, "items.jsonl"), goneFile = join(out, "gone.txt");

let ids = (await text(idsFile)).split("\n").filter(Boolean);
if (!ids.length) {
  console.log("reading the sitemap…");
  const index = await page(`${base}/sitemap`);
  const set = new Set<string>();
  for (const u of shardUrls(index ?? "")) {
    const xml = await page(u.replace("https://chromewebstore.google.com", base));
    for (const [id] of shardEntries(xml ?? "")) set.add(id);
  }
  if (set.size < SCAN.minIds && base === SCAN.storeBase) throw new Error(`incomplete sitemap: ${set.size} ids`);
  ids = [...set].sort();
  await Bun.write(idsFile, ids.join("\n") + "\n");
}

const done = new Set([...parseReads(await text(itemsFile)).keys(), ...(await text(goneFile)).split("\n").filter(Boolean)]);
const todo = ids.filter((i) => !done.has(i)).slice(0, limit);
console.log(`${ids.length} ids, ${done.size} done before, ${todo.length} to read now, ${connections} at a time`);

let next = 0, read = 0, gone = 0, failed = 0, streak = 0, firstError = "";
const t0 = Date.now();
const report = () => {
  const n = read + gone + failed, rate = n / ((Date.now() - t0) / 1000);
  const left = rate > 0 ? (todo.length - n) / rate : 0;
  console.log(`${n}/${todo.length}  read ${read}, gone ${gone}, failed ${failed}  ${rate.toFixed(1)}/s  about ${(left / 3600).toFixed(1)} h left`);
};
let stop = false;
process.on("SIGINT", () => { if (stop) process.exit(1); stop = true; console.log("\nstopping after the pages in flight… (Ctrl-C again to quit now)"); });

const worker = async () => {
  while (!stop && next < todo.length) {
    const id = todo[next++];
    try {
      const html = await page(`${base}/detail/x/${id}?hl=en`);
      if (html === null) {
        await appendFile(goneFile, id + "\n");
        gone++;
      } else {
        const x = parseItems(html).get(id);
        if (!x) {
          // the store's own page for this id, with nothing in it: listed in the sitemap, not shown to the public
          if (!html.includes(`request:["${id}"]`)) throw new Error(`no store data for ${id} (${html.length} bytes)`);
          await appendFile(goneFile, id + "\n");
          gone++;
          streak = 0;
          continue;
        }
        const line: Read = { id: x.id, name: x.name, users: x.users, rating: x.rating, nr: x.nr, cat: x.cat, site: x.site, created: x.created, desc: x.desc ?? null,
          ...(x.updated ? { updated: x.updated } : {}), ...(x.pub ? { pub: x.pub } : {}), ...(x.icon ? { icon: x.icon } : {}), read: today() };
        await appendFile(itemsFile, JSON.stringify(line) + "\n");
        read++;
      }
      streak = 0;
    } catch (e) {
      failed++;
      firstError ||= String(e instanceof Error ? e.message : e);
      if (++streak >= 40 && !stop) { stop = true; console.log(`40 pages failed in a row (${firstError}): stopping. Wait a while, then run again.`); }
    }
    if ((read + gone + failed) % 500 === 0) report();
  }
};
await Promise.all(Array.from({ length: Math.max(1, connections) }, worker));
report();
if (failed) console.log(`${failed} pages failed (first: ${firstError}); run again to retry them`);
const left = ids.length - done.size - read - gone;
console.log(left > 0 ? `${left} still to read: run \`bun run backfill ${out}\` again` : `all read: run \`bun run backfill:import ${out} <DATA_DIR>\``);
