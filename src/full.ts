/**
 * The whole store as far as anything has read it: the one-time backfill (backfill/items-<a..p>.csv),
 * the rolling re-reads of the last 30 days (runs/<day>/refresh.csv) and the scan's catalog, the newest
 * reading of each extension winning. Every extension then has its full name, launch date, user count
 * and publisher, and not only the ones that appeared since the first scan.
 *
 * Read once per process: the scan's steps and the build all use the same map.
 */
import { REMOVED } from "./config";
import { COLS } from "./backfill";
import { toks } from "./check";
import type { Store } from "./store";
import type { CatalogItem } from "./types";

const C = Object.fromEntries(COLS.map((k, i) => [k, i])) as Record<(typeof COLS)[number], number>;
const num = (v: string | undefined) => (v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const time = (v: string | undefined) => (v ? Date.parse(v + "T00:00:00Z") / 1000 : null);

/**
 * The rows of a CSV file, like parseCsv, but fast on 100 MB: a line without quotes is split as it is,
 * and only a quoted field is walked character by character.
 */
export function* csvRows(t: string): Generator<string[]> {
  let i = 0;
  const n = t.length;
  while (i < n) {
    let end = t.indexOf("\n", i);
    if (end < 0) end = n;
    const q = t.indexOf('"', i);
    if (q < 0 || q > end) {
      const line = t.charCodeAt(end - 1) === 13 ? t.slice(i, end - 1) : t.slice(i, end);
      if (line) yield line.split(",");
      i = end + 1;
      continue;
    }
    const row: string[] = [];
    let cell = "", quoted = false;
    for (; i < n; i++) {
      const ch = t[i];
      if (quoted) {
        if (ch === '"') {
          if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
        } else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && t[i + 1] === "\n") i++;
        i++;
        break;
      } else cell += ch;
    }
    row.push(cell);
    yield row;
  }
}

/**
 * Put the rows of one backfill or refresh CSV into `into`; a row replaces what is there only when it was
 * read on the same day or later. The summary is left out: a term is matched on names, and the summaries
 * of 400,000 extensions are most of the memory.
 */
export function addCsv(into: Map<string, CatalogItem>, text: string) {
  let head = true;
  for (const r of csvRows(text)) {
    if (head) { head = false; continue; }
    if (r.length <= C.read || r[0].length !== 32 || !/^[a-p]{32}$/.test(r[0])) continue;
    const read = r[C.read], was = into.get(r[0]);
    if (was && was.read > read) continue;
    const pub = r[C.publisher] ? { id: r[C.publisher], name: was?.pub?.id === r[C.publisher] ? was.pub.name : null } : null;
    into.set(r[0], {
      id: r[0], name: r[C.name], users: num(r[C.users]), rating: num(r[C.rating]), nr: num(r[C.ratings]), cat: r[C.category] || null,
      created: time(r[C.created]), updated: time(r[C.updated]), site: r[C.site] || null, pub, seen: was?.seen ?? read, read,
    });
  }
}

/** Put the catalog in: its readings carry the publisher's name, which the CSV files do not. */
export function addCatalog(into: Map<string, CatalogItem>, catalog: Iterable<CatalogItem>) {
  for (const x of catalog) {
    const was = into.get(x.id);
    if (!was || was.read <= x.read) into.set(x.id, { ...x, seen: was && was.seen < x.seen ? was.seen : x.seen });
    else if (x.pub?.name && was.pub?.id === x.pub.id && !was.pub.name) was.pub = { id: x.pub.id, name: x.pub.name };
  }
}

const cache = new WeakMap<Store, Promise<Map<string, CatalogItem>>>();

/** Every extension the backfill or a re-read has seen (no catalog: callers add their own). Empty when there is no backfill. */
export function loadFull(st: Store): Promise<Map<string, CatalogItem>> {
  let p = cache.get(st);
  if (!p) {
    p = (async () => {
      const out = new Map<string, CatalogItem>();
      const files = (await st.list("backfill/")).filter((k) => /^backfill\/items-[a-p]\.csv$/.test(k));
      // the re-reads after the backfill, oldest first so the newest wins
      files.push(...(await st.list("runs/")).filter((k) => /^runs\/\d{4}-\d\d-\d\d\/refresh\.csv$/.test(k)).sort());
      for (const k of files) addCsv(out, (await st.getText(k)) ?? "");
      for (const id of REMOVED) out.delete(id);
      return out;
    })();
    cache.set(st, p);
  }
  return p;
}

/** The one-line summaries of these extensions as the store shows them, the newest reading of each. */
export async function rawSummaries(st: Store, ids: ReadonlySet<string>): Promise<Map<string, string>> {
  const best = new Map<string, { read: string; s: string }>();
  for (const k of [...(await st.list("backfill/")).filter((k) => /^backfill\/items-[a-p]\.csv$/.test(k)), ...(await st.list("runs/")).filter((k) => /^runs\/\d{4}-\d\d-\d\d\/refresh\.csv$/.test(k)).sort()])
    for (const r of csvRows((await st.getText(k)) ?? "")) {
      if (r.length <= C.read || !ids.has(r[0])) continue;
      const was = best.get(r[0]);
      if (!was || was.read <= r[C.read]) best.set(r[0], { read: r[C.read], s: r[C.summary].replace(/\s+/g, " ").trim() });
    }
  return new Map([...best].map(([id, v]) => [id, v.s]));
}

const sumCache = new WeakMap<Store, Promise<Map<string, string>>>();

/**
 * The words of every extension's one-line summary (as toks() gives them, joined by spaces), from the same
 * files as loadFull, the newest reading winning. Kept apart from loadFull so only the term matching pays
 * for them: a term is matched on the summary as well as the name, which finds the extensions that do the
 * thing without saying it in their name (what a store search would show).
 */
export function loadSummaries(st: Store): Promise<Map<string, string>> {
  let p = sumCache.get(st);
  if (!p) {
    p = (async () => {
      const best = new Map<string, { read: string; s: string }>();
      const files = (await st.list("backfill/")).filter((k) => /^backfill\/items-[a-p]\.csv$/.test(k));
      files.push(...(await st.list("runs/")).filter((k) => /^runs\/\d{4}-\d\d-\d\d\/refresh\.csv$/.test(k)).sort());
      for (const k of files) {
        let head = true;
        for (const r of csvRows((await st.getText(k)) ?? "")) {
          if (head) { head = false; continue; }
          if (r.length <= C.read || !/^[a-p]{32}$/.test(r[0])) continue;
          const was = best.get(r[0]);
          if (was && was.read > r[C.read]) continue;
          best.set(r[0], { read: r[C.read], s: toks(r[C.summary]).join(" ") });
        }
      }
      const out = new Map<string, string>();
      for (const [id, v] of best) if (v.s && !REMOVED.includes(id)) out.set(id, v.s);
      return out;
    })();
    sumCache.set(st, p);
  }
  return p;
}
