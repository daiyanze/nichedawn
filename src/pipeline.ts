/**
 * The daily scan as independent fetch batches plus a few merge steps (scripts/scan.ts runs the
 * batches one at a time; each writes its result as a part file under tmp/ that the next merge reads).
 *
 *   start ── sitemap batches ── diff ── details batches ── terms ── lookup batches ── evidence ── report ── finish
 *
 * Only two kinds of store page are read: the sitemap and extension detail pages.
 */
import { GAP, JUDGE as J, REFRESH, REMOVED, SCAN, WATCH_TERMS } from "./config";
import { COLS as ITEM_COLS, row as itemRow } from "./backfill";
import type { RereadSet } from "./me";
import { due } from "./refresh";
import { dayHealth, sentinelFaults, sentinelVerdict, shrinkFault, SENTINELS, type DayCounts, type Sentinel, type SentinelResult } from "./health";
import { makeBrief, type Brief } from "./brief";
import { csv, parseCsv } from "./csv";
import { blobs, parseItems, shardEntries, shardUrls, slugName } from "./cws";
import { entrants, hasPhrase, stat, toks } from "./check";
import { loadExtra } from "./extra";
import { followedTerms } from "./follows";
import { findGaps } from "./gaps";
import { followUps, payoff } from "./record";
import { replay } from "./replay";
import { COLS, judgeAll } from "./judge";
import { find, grams } from "./terms";
import { addCatalog, loadFull, loadSummaries } from "./full";
import { getJson, putJson, type Store } from "./store";
import type { Candidate, CatalogItem, Details, DayData, DayMeta, Evidence, Item, Stat, TermIndex } from "./types";

export type FetchText = (url: string) => Promise<string>;
export type Kind = "shards" | "details" | "lookup" | "refresh";
export interface Job {
  run: string;
  day: string;
  kind: Kind;
  k: number;
  urls?: string[];
}
interface Part<T> {
  ok: boolean;
  errors: number;
  data: T;
}
export interface Ctx {
  store: Store;
  fetchText: FetchText;
  base: string;
  day: string;
  run: string;
  /** the terms people follow, the most followed first (scripts/followed.ts) */
  followed?: string[];
  /** the extensions on the Wins page (scripts/followed.ts), read every day */
  wins?: string[];
  /** the extensions on people's own lists (scripts/followed.ts), read every day */
  mine?: string[];
  /** how often extensions are read again (scripts/followed.ts); without it, as REFRESH.first says */
  reread?: RereadSet;
}

/** Today in Tokyo (the scan runs at 06:00 JST, which is still yesterday in UTC). */
export const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
export const batches = (n: number, size: number) => Math.ceil(n / size);
const tmp = (c: { run: string }, ...p: (string | number)[]) => ["tmp", c.run, ...p].join("/");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SLIM = (x: Item): Item => ({ id: x.id, name: x.name, users: x.users, cat: x.cat, site: x.site, created: x.created, rating: x.rating, nr: x.nr,
  ...(x.updated ? { updated: x.updated } : {}), ...(x.pub ? { pub: x.pub } : {}), ...(x.icon ? { icon: x.icon } : {}) });
const CATALOG = "catalog/items.json";
/** What the catalog keeps of a reading: everything but the summary, which stays in the day's evidence only. */
const noDesc = ({ desc: _, ...x }: Item): Item => x;
const iso = (t: number | null) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : "");

/** First error seen in this process, kept so the log can say why fetches failed. */
export const firstError: { msg?: string } = {};

/**
 * Fetch a page, up to SCAN.retries tries, SCAN.retryDelayMs apart. `check` can reject a 200 page
 * (a block page with no store data). A 404 is final: the extension is gone.
 */
async function get(c: Ctx, url: string, check?: (html: string) => void, tries = SCAN.retries): Promise<string> {
  let last: unknown;
  for (let t = 0; t < tries; t++) {
    if (t) await sleep(SCAN.retryDelayMs);
    try {
      const html = await c.fetchText(url);
      check?.(html);
      return html;
    } catch (e) {
      last = e;
      if (String(e).includes("HTTP 404")) break;
    }
  }
  firstError.msg ??= String(last instanceof Error ? last.message : last);
  throw last;
}

/** Run fns with at most `limit` at once; a failure gives null. */
export async function pool<T>(fns: (() => Promise<T>)[], limit = SCAN.connections): Promise<(T | null)[]> {
  const out: (T | null)[] = new Array(fns.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < fns.length) {
      const i = next++;
      try {
        out[i] = await fns[i]();
      } catch {
        out[i] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, fns.length) }, worker));
  return out;
}


/** A store page with no data blobs is a block or captcha page, not an empty result: fail it so it is retried and counted. */
function storePage(html: string, url: string) {
  if (!blobs(html).length) {
    const title = (html.match(/<title>([^<]*)/)?.[1] ?? html.slice(0, 80)).trim();
    throw new Error(`no store data in ${url} (${html.length} bytes, "${title}")`);
  }
  return html;
}



// ---------------------------------------------------------------- start and batches

/**
 * Read the sentinels (health.ts) and stop the scan when they do not read as known: either the store is
 * refusing us or its pages changed, and in both cases the day's numbers would be wrong.
 */
export async function sentinels(c: Ctx, list: Sentinel[] = SENTINELS) {
  const results = await pool(list.map((s) => async (): Promise<SentinelResult> => {
    const url = `${c.base}/detail/x/${s.id}?hl=en`;
    try {
      return { id: s.id, name: s.name, faults: sentinelFaults(s, parseItems(await get(c, url, (h) => void storePage(h, url), 2)).get(s.id)) };
    } catch (e) {
      return { id: s.id, name: s.name, fetchError: String(e instanceof Error ? e.message : e).slice(0, 160), faults: [] };
    }
  }));
  const done = results.map((r, i) => r ?? { id: list[i].id, name: list[i].name, fetchError: "failed", faults: [] });
  const fault = sentinelVerdict(done);
  if (fault) throw new Error(fault);
  return { sentinels: done.length, good: done.filter((r) => !r.fetchError && !r.faults.length).length };
}

/** Write runs/<day>/health.json: the day's problems, if any (health.ts). The workflow fails on them after saving. */
export async function health(c: Ctx, counts: Omit<DayCounts, "ids" | "prevIds" | "new">) {
  const days = await getJson<Record<string, DayMeta>>(c.store, "index/days.json", {});
  const meta = days[c.day];
  if (!meta) throw new Error(`no results for ${c.day}`);
  const h = dayHealth(c.day, { ids: meta.ids, new: meta.new, prevIds: days[meta.prev]?.ids ?? 0, ...counts });
  await putJson(c.store, `runs/${c.day}/health.json`, h);
  return { ok: h.ok, problems: h.problems, notes: h.notes, counts: h.counts };
}

export async function start(c: Ctx) {
  const shards = shardUrls(await get(c, `${c.base}/sitemap`)).map((u) => u.replace("https://chromewebstore.google.com", c.base));
  // the newest snapshot before this day, so re-running a day compares with the day before
  const prev = (await c.store.list("snap/")).map((k) => k.match(/^snap\/(\d{4}-\d{2}-\d{2})\.txt$/)?.[1]).filter((d): d is string => !!d && d < c.day).sort().pop() ?? "";
  return { shards, prev };
}

/** One batch of fetching. Writes tmp/<run>/<kind>/<k>.json and returns its size. */
export async function runJob(c: Ctx, job: Job): Promise<{ ok: boolean; errors: number; n: number }> {
  let part: Part<unknown>;
  if (job.kind === "shards") {
    const res = await pool(job.urls!.map((u) => () => get(c, u).then(shardEntries)));
    const failed = res.filter((r) => r === null).length;
    part = { ok: failed === 0, errors: failed, data: res.flatMap((r) => r ?? []) };
  } else if (job.kind === "refresh") {
    part = await refreshBatch(c, job.k);
  } else {
    // details: the ids that are new today; lookup: the ids whose name or summary has one of today's terms
    const ids = ((await c.store.getText(tmp(c, job.kind === "details" ? "new.txt" : "need.txt"))) ?? "").split("\n").filter(Boolean);
    const mine = (job.kind === "details" ? ids.slice(0, SCAN.maxNew) : ids).slice(job.k * SCAN.detailsPerBatch, (job.k + 1) * SCAN.detailsPerBatch);
    // the store's own page for an id with no listing in it (the sitemap lists it, the store does not show it)
    // is an answer, not an error, as in the re-read: undefined; only a failed read is null
    const res = await pool(mine.map((i) => async () => {
      const url = `${c.base}/detail/x/${i}?hl=en`;
      const html = await get(c, url, (h) => { if (!h.includes(`request:["${i}"]`)) storePage(h, url); }).catch((e) => {
        if (String(e).includes("HTTP 404")) return "";
        throw e;
      });
      return (html ? parseItems(html).get(i) : undefined) ?? undefined;
    }));
    const data: Record<string, Item> = {};
    for (const v of res) if (v) data[v.id] = { ...SLIM(v), desc: v.desc ?? null };
    part = { ok: true, errors: res.filter((r) => r === null).length, data };
    await putMore(c, job.kind, job.k, res);
  }
  await putJson(c.store, tmp(c, job.kind, `${job.k}.json`), part);
  const n = Array.isArray(part.data) ? part.data.length : Object.keys(part.data as object).length;
  return { ok: part.ok, errors: part.errors, n };
}

/**
 * One batch of the rolling re-read. A page of the store's own with no listing in it (an id the sitemap
 * lists but the store does not show) is not an error and is not retried. Once the time is up, or a batch
 * mostly failed (the store is refusing us), the batches left do nothing.
 */
async function refreshBatch(c: Ctx, k: number): Promise<Part<Record<string, Item>>> {
  const plan = await getJson<{ started: number; stop?: string } | null>(c.store, tmp(c, "refresh.json"), null);
  if (!plan || plan.stop) return { ok: false, errors: 0, data: {} };
  if (Date.now() - plan.started > REFRESH.maxMinutes * 60_000) {
    await putJson(c.store, tmp(c, "refresh.json"), { ...plan, stop: `out of time at batch ${k}` });
    return { ok: false, errors: 0, data: {} };
  }
  const ids = ((await c.store.getText(tmp(c, "refresh.txt"))) ?? "").split("\n").filter(Boolean).slice(k * SCAN.detailsPerBatch, (k + 1) * SCAN.detailsPerBatch);
  let empty = 0;
  const res = await pool(ids.map((i) => async () => {
    const url = `${c.base}/detail/x/${i}?hl=en`;
    const html = await get(c, url, (h) => { if (!h.includes(`request:["${i}"]`)) storePage(h, url); }, REFRESH.tries).catch((e) => {
      if (String(e).includes("HTTP 404")) return "";
      throw e;
    });
    const x = html ? parseItems(html).get(i) : undefined;
    if (!x) { empty++; return undefined; }
    return { ...SLIM(x), desc: x.desc ?? null, ...(x.more ? { more: x.more } : {}) } as Item;
  }));
  const data: Record<string, Item> = {};
  for (const v of res) if (v) { const { more: _, ...x } = v; data[v.id] = x; }
  await putMore(c, "refresh", k, res);
  const errors = res.filter((r) => r === null).length;
  if (errors > ids.length / 2) await putJson(c.store, tmp(c, "refresh.json"), { ...plan, stop: `batch ${k}: ${errors} of ${ids.length} pages failed (${firstError.msg ?? "no message"})` });
  return { ok: true, errors, data };
}

/** Choose today's re-reads (see refresh.ts) and start the clock. Returns how many. */
export async function planRefresh(c: Ctx) {
  const now = Date.now() / 1000;
  const snap = parseSnapshot((await c.store.getText(`snap/${c.day}.txt`)) ?? "");
  const age = new Map<string, number>();
  // the launch dates of the whole store: the catalog alone has only the ones the scan has met itself, and all others would count as old
  for (const x of (await knownItems(c.store, await loadCatalog(c.store))).values()) if (x.created) age.set(x.id, Math.floor((now - x.created) / 86400));
  const lines = async (f: string) => ((await c.store.getText(tmp(c, f))) ?? "").split("\n").filter(Boolean);
  const skip = new Set([...(await lines("new.txt")).slice(0, SCAN.maxNew), ...(await lines("need.txt"))]);
  const ids = due(snap.keys(), c.day, age, skip, c.reread);
  await c.store.putText(tmp(c, "refresh.txt"), ids.join("\n"));
  await putJson(c.store, tmp(c, "refresh.json"), { started: Date.now() });
  return { refresh: ids.length };
}

/** One line of runs/<day>/details.jsonl: an extension's Details with the rating, names and summary read with them. */
export interface DetailLine extends Details {
  id: string;
  rating: number | null;
  ratings: number | null;
  pubName: string | null;
  /** its name and summary, to notice when they change (scripts/d1.ts) */
  name: string | null;
  summary: string | null;
}

/** Keep the Details of a batch's pages apart from its Items (tmp/<run>/<kind>-more/<k>.json). */
async function putMore(c: Ctx, kind: Kind, k: number, res: (Item | null | undefined)[]) {
  const lines: DetailLine[] = [];
  for (const v of res) if (v?.more) lines.push({ id: v.id, ...v.more, rating: v.rating ?? null, ratings: v.nr ?? null, pubName: v.pub?.name ?? null, name: v.name || null, summary: v.desc || null });
  await putJson(c.store, tmp(c, `${kind}-more`, `${k}.json`), lines);
}

/**
 * Every detail page read today (new extensions, term lookups, the re-read), as runs/<day>/details.jsonl for D1
 * (scripts/d1.ts). The scan workflow leaves this file out of the data repository: at tens of thousands of lines a
 * day it would grow the repository fast, and D1 keeps what changed.
 */
export async function saveDetails(c: Ctx, counts: Partial<Record<Kind, number>>) {
  const by = new Map<string, DetailLine>();
  for (const kind of ["details", "lookup", "refresh"] as const)
    for (let k = 0; k < (counts[kind] ?? 0); k++) for (const l of await getJson<DetailLine[]>(c.store, tmp(c, `${kind}-more`, `${k}.json`), [])) by.set(l.id, l);
  await c.store.putText(`runs/${c.day}/details.jsonl`, [...by.values()].map((l) => JSON.stringify(l)).join("\n"), "application/jsonl");
  return { details: by.size };
}

/** Write what the re-read got to runs/<day>/refresh.csv (the columns of the backfill files). */
export async function saveRefresh(c: Ctx, n: number) {
  const rows: (string | number)[][] = [];
  let errors = 0;
  for (const p of await readParts<Record<string, Item>>(c, "refresh", n)) {
    errors += p.errors;
    for (const v of Object.values(p.data ?? {})) rows.push(itemRow({ ...v, read: c.day }));
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  await c.store.putText(`runs/${c.day}/refresh.csv`, csv([[...ITEM_COLS], ...rows]), "text/csv; charset=utf-8");
  const plan = await getJson<{ stop?: string }>(c.store, tmp(c, "refresh.json"), {});
  return { read: rows.length, errors, ...(plan.stop ? { stopped: plan.stop } : {}) };
}

async function readParts<T>(c: Ctx, kind: Kind, n: number): Promise<Part<T>[]> {
  const out: Part<T>[] = [];
  for (let k = 0; k < n; k++) out.push(await getJson<Part<T>>(c.store, tmp(c, kind, `${k}.json`), { ok: false, errors: 1, data: null as T }));
  return out;
}

// ---------------------------------------------------------------- snapshots and the catalog

/** A snapshot file: one "id<TAB>slug" per line, sorted by id (older snapshots have the id only). */
export function parseSnapshot(text: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const line of text.split("\n")) {
    if (!line) continue;
    const t = line.indexOf("\t");
    m.set(t < 0 ? line : line.slice(0, t), t < 0 ? "" : line.slice(t + 1));
  }
  return m;
}

/** Today's snapshot, the diff against the previous one, and the new-id list for details. */
export async function diff(c: Ctx, nShardBatches: number, prev: string) {
  const parts = await readParts<[string, string][]>(c, "shards", nShardBatches);
  if (parts.some((p) => !p.ok)) throw new Error(`sitemap: ${parts.filter((p) => !p.ok).length} batch(es) failed`);
  const cur = new Map<string, string>();
  for (const p of parts) for (const [id, slug] of p.data) if (!cur.has(id)) cur.set(id, slug);
  if (cur.size < SCAN.minIds) throw new Error(`incomplete sitemap: ${cur.size} ids`);
  const ids = [...cur.keys()].sort();
  await c.store.putText(`snap/${c.day}.txt`, ids.map((i) => `${i}\t${cur.get(i)}`).join("\n"));
  let neu: string[] = [];
  const gone: string[] = [];
  const oldText = prev ? await c.store.getText(`snap/${prev}.txt`) : null;
  if (oldText) {
    const old = parseSnapshot(oldText);
    const shrunk = shrinkFault(cur.size, old.size);
    if (shrunk) throw new Error(shrunk);
    neu = ids.filter((i) => !old.has(i));
    // an id taken out on request (config.REMOVED) leaves the snapshot without having left the store
    for (const i of old.keys()) if (!cur.has(i) && !REMOVED.includes(i)) gone.push(i);
  }
  await c.store.putText(tmp(c, "new.txt"), neu.join("\n"));
  await c.store.putText(tmp(c, "gone.txt"), gone.join("\n"));
  return { ids: ids.length, new: neu.length, gone: gone.length };
}

/**
 * Every extension whose detail page was read, kept between days. The first time, it is filled from the
 * new.csv files of earlier runs.
 */
export async function loadCatalog(st: Store): Promise<Map<string, CatalogItem>> {
  const saved = await st.getText(CATALOG);
  if (saved) return new Map(Object.entries(JSON.parse(saved) as Record<string, CatalogItem>).filter(([id]) => !REMOVED.includes(id)));
  const cat = new Map<string, CatalogItem>();
  for (const key of (await st.list("runs/")).filter((k) => k.endsWith("/new.csv"))) {
    const day = key.split("/")[1];
    const [, ...rows] = parseCsv((await st.getText(key)) ?? "");
    for (const r of rows) {
      if (r.length < 8 || cat.has(r[0]) || REMOVED.includes(r[0])) continue;
      const n = (v: string) => (v === "" || isNaN(Number(v)) ? null : Number(v));
      cat.set(r[0], { id: r[0], name: r[1], users: n(r[2]), rating: n(r[3]), nr: n(r[4]), cat: r[5] || null,
        created: r[6] ? Date.parse(r[6] + "T00:00:00Z") / 1000 : null, site: r[7] || null, seen: day, read: day });
    }
  }
  return cat;
}

/** Keep what can still matter: launched within 200 days, or read within 30. */
function pruneCatalog(cat: Map<string, CatalogItem>, day: string, now: number) {
  const readCut = new Date(Date.parse(day) - 30 * 864e5).toISOString().slice(0, 10);
  for (const [id, x] of cat) if (x.read < readCut && !(x.created && now - x.created <= 200 * 86400)) cat.delete(id);
}

// ---------------------------------------------------------------- terms

/** The whole store as far as anything has read it (full.ts), with the catalog's readings over it. */
export async function knownItems(st: Store, catalog: Map<string, CatalogItem>): Promise<Map<string, CatalogItem>> {
  const known = new Map(await loadFull(st));
  addCatalog(known, catalog.values());
  return known;
}

/**
 * A reading that can stand for today's: from yesterday or today for an extension launched in the last
 * SCAN.youngDays (its count still moves fast), within SCAN.keptDays for any other. The rolling re-read
 * keeps most of the store within that.
 */
export function current(x: CatalogItem, day: string, now: number): boolean {
  const ago = (n: number) => new Date(Date.parse(day) - n * 864e5).toISOString().slice(0, 10);
  const young = !x.created || now - x.created <= SCAN.youngDays * 86400;
  return x.read >= ago(young ? 1 : SCAN.keptDays);
}

/**
 * The matches of a term with too many to read: its SCAN.matchBig biggest (so the leader and any 10,000+ one
 * are counted, whatever their age), then the newest of those with the term in their name, then the newest
 * of those with it only in their summary.
 */
export function capMatches(ids: string[], known: Map<string, Item>, cap = SCAN.matchCap, big = SCAN.matchBig, byName = ids.length): string[] {
  const users = (i: string) => known.get(i)?.users ?? -1, born = (i: string) => known.get(i)?.created ?? 0;
  const top = [...ids].sort((a, b) => users(b) - users(a)).slice(0, big).filter((i) => users(i) > 0);
  const keep = new Set(top);
  for (const part of [ids.slice(0, byName), ids.slice(byName)]) {
    for (const i of [...part].sort((a, b) => born(b) - born(a))) {
      if (keep.size >= cap) break;
      keep.add(i);
    }
  }
  return ids.filter((i) => keep.has(i));
}

/**
 * Ids with every word of the term in their name (the words of the full name when known, of the slug
 * otherwise), then, given summaries, those with the term's words in a row in their summary only (scattered
 * words in a sentence are mostly another thing: "status dots for chatgpt"). `byName` counts the first.
 * Words match whole, plurals too: "tab" finds "tabs" and not "table".
 */
export function matchTerm(term: string, names: [string, string][], sums?: Map<string, string>): { ids: string[]; byName: number } {
  const qt = toks(term);
  if (!qt.length) return { ids: [], byName: 0 };
  const ix = wordIndex(names, sums);
  const name = hits(ix.name, qt);
  const inName = new Set(name);
  const sum = sums ? hits(ix.sum, qt).filter((i) => !inName.has(i) && hasPhrase(sums.get(names[i][0]) ?? "", qt)) : [];
  return { ids: [...name, ...sum].map((i) => names[i][0]), byName: name.length };
}

type Postings = Map<string, number[]>;
const indexCache = new WeakMap<[string, string][], { sums?: Map<string, string>; name: Postings; sum: Postings }>();

/** For each word, the positions in `names` whose name (and, apart, whose summary) has it; made once per list. */
function wordIndex(names: [string, string][], sums?: Map<string, string>) {
  let ix = indexCache.get(names);
  if (ix && ix.sums === sums) return ix;
  const add = (m: Postings, text: string, i: number) => {
    for (const w of new Set(text.split(" "))) if (w) (m.get(w) ?? m.set(w, []).get(w)!).push(i);
  };
  const name: Postings = new Map(), sum: Postings = new Map();
  for (let i = 0; i < names.length; i++) {
    add(name, names[i][1], i);
    const s = sums?.get(names[i][0]);
    if (s) add(sum, s, i);
  }
  indexCache.set(names, (ix = { sums, name, sum }));
  return ix;
}

/** The positions that have every word of the term (as check.hasWord counts a word: plurals too), in order. */
function hits(m: Postings, qt: string[]): number[] {
  const lists = qt.map((w) => {
    const forms = [w, w + "s", w + "es", ...(w.length > 3 && w.endsWith("s") ? [w.slice(0, -1)] : [])];
    const all = forms.flatMap((f) => m.get(f) ?? []);
    return forms.filter((f) => m.has(f)).length > 1 ? [...new Set(all)].sort((a, b) => a - b) : all;
  }).sort((a, b) => a.length - b.length);
  let out = lists[0] ?? [];
  for (const l of lists.slice(1)) {
    const s = new Set(l);
    out = out.filter((i) => s.has(i));
    if (!out.length) break;
  }
  return out;
}

export async function findTerms(c: Ctx, nDetails: number) {
  const now = Date.now() / 1000;
  const fresh = new Map<string, Item>();
  let detailErrors = 0;
  for (const p of await readParts<Record<string, Item>>(c, "details", nDetails)) {
    detailErrors += p.errors;
    for (const v of Object.values(p.data ?? {})) fresh.set(v.id, v);
  }
  const catalog = await loadCatalog(c.store);
  for (const v of fresh.values()) catalog.set(v.id, { ...noDesc(v), seen: catalog.get(v.id)?.seen ?? c.day, read: c.day });
  const snap = parseSnapshot((await c.store.getText(`snap/${c.day}.txt`)) ?? "");
  // the whole store with full names and launch dates (the backfill and the re-reads), today's readings over it
  const known = await knownItems(c.store, catalog);

  // how many older extensions carry each term: the whole store by full name (by slug where never read), minus the recent ones
  const recent = (x: Item) => !!x.created && now - x.created <= 90 * 86400;
  const oldCounts = new Map<string, number>();
  for (const [id, slug] of snap) {
    const k = known.get(id);
    if (k && (recent(k) || fresh.has(id))) continue;
    for (const g of grams(k?.name ?? slugName(slug))) oldCounts.set(g, (oldCounts.get(g) ?? 0) + 1);
  }
  const its = [...known.values()].filter((x) => recent(x) && snap.has(x.id));
  const cand: Candidate[] = find(its, now, 45, 90, 3, oldCounts);
  // terms concentrated in ids that appeared since the last snapshot (3+ publishers)
  if (fresh.size) {
    const by = new Map<string, Item[]>();
    for (const x of fresh.values()) for (const g of grams(x.name)) (by.get(g) ?? by.set(g, []).get(g)!).push(x);
    const known = new Set(cand.map((t) => t.term));
    const allg = new Map(oldCounts);
    for (const x of its) if (!fresh.has(x.id)) for (const g of grams(x.name)) allg.set(g, (allg.get(g) ?? 0) + 1);
    for (const [g, v] of by) {
      if (!known.has(g) && v.length >= 3 && (allg.get(g) ?? 0) <= v.length && new Set(v.map((a) => a.site || a.id)).size >= 3)
        cand.push({ term: g, n_new: v.length, n_old: allg.get(g) ?? 0, users: v.reduce((s, a) => s + (a.users ?? 0), 0),
          top: Math.max(...v.map((a) => a.users ?? 0)), first_days_ago: 1, last_days_ago: 0, examples: v.slice(0, 3).map((a) => a.name.slice(0, 60)) });
    }
  }
  // every new extension with its details, for the data repository and D1
  await c.store.putText(`runs/${c.day}/new.csv`, csv([["id", "name", "users", "rating", "ratings", "category", "created", "site", "icon"],
    ...[...fresh.values()].sort((a, b) => (b.users ?? 0) - (a.users ?? 0))
      .map((x) => [x.id, x.name, x.users ?? "", x.rating ?? "", x.nr ?? "", x.cat ?? "", iso(x.created), x.site ?? "", x.icon ?? ""])]), "text/csv; charset=utf-8");

  // the extensions of each term: every id in the store whose name has the term, then those whose summary has it
  // plus the terms flagged earlier that are due for a 7, 30 or 90 day reading (the track record)
  const idx = await getJson<TermIndex>(c.store, "index/terms.json", {});
  const own = [...new Set([...cand.slice(0, SCAN.maxTerms).map((t) => t.term), ...WATCH_TERMS, ...followUps(idx, c.day)])];
  const names: [string, string][] = [...snap].map(([id, slug]) => [id, toks(known.get(id)?.name ?? slugName(slug)).join(" ")]);
  const sums = new Map(await loadSummaries(c.store));
  for (const v of fresh.values()) if (v.desc) sums.set(v.id, toks(v.desc).join(" "));
  // and the terms people follow. The day's files are public, so a term no extension uses stays out of them: it could be
  // anything a person typed
  const followed = followedTerms((c.followed ?? []).filter((t) => matchTerm(t, names, sums).ids.length), own, idx, c.day, SCAN.maxFollowed);
  const terms = [...own, ...followed];
  const match: Record<string, string[]> = {};
  const capped: Record<string, number> = {};
  const need = new Set<string>();
  // a match whose last reading is recent enough is taken as read (see current()); the rest are read today
  const kept: Record<string, Item> = {};
  for (const q of terms) {
    let { ids, byName } = matchTerm(q, names, sums);
    if (ids.length > SCAN.matchCap) {
      capped[q] = ids.length;
      ids = capMatches(ids, known, SCAN.matchCap, SCAN.matchBig, byName);
    }
    match[q] = ids;
    for (const i of ids) {
      if (fresh.has(i)) continue;
      const k = known.get(i);
      // the summary goes with it, so a match on the summary counts as relevant (check.stat)
      if (k && current(k, c.day, now)) kept[i] = sums.has(i) ? { ...SLIM(k), desc: sums.get(i)! } : SLIM(k);
      else need.add(i);
    }
  }
  // the extensions on the Wins page, on people's own lists and followed by somebody are read every day
  for (const id of [...(c.wins ?? []), ...(c.mine ?? [])]) if (snap.has(id) && !fresh.has(id)) { need.add(id); delete kept[id]; }
  await c.store.putText(tmp(c, "need.txt"), [...need].join("\n"));
  await putJson(c.store, tmp(c, "kept.json"), kept);
  await putJson(c.store, tmp(c, "terms.json"), { now, terms, match, capped });
  const cats = new Map<string, number>();
  for (const x of fresh.values()) cats.set(niceCat(x.cat), (cats.get(niceCat(x.cat)) ?? 0) + 1);
  return { terms: terms.length, followed: followed.length, catalog: catalog.size, known: known.size, fresh: fresh.size, detailErrors, lookups: need.size, kept: Object.keys(kept).length,
    cats: [...cats].sort((a, b) => b[1] - a[1]).slice(0, 12) as [string, number][] };
}

const niceCat = (cat: string | null) => {
  const s = (cat || "other").split("/").pop()!.replaceAll("_", " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Put what was read today into the catalog and write the day's evidence file. */
export async function evidence(c: Ctx, nDetails: number, nLookup: number, base: Omit<Evidence["base"], "checkErrors">, cats: [string, number][]) {
  const t = await getJson<{ now: number; terms: string[]; match: Record<string, string[]>; capped: Record<string, number> }>(c.store, tmp(c, "terms.json"), { now: 0, terms: [], match: {}, capped: {} });
  const read = new Map<string, Item>();
  let lookupErrors = 0, lookups = 0;
  for (const p of await readParts<Record<string, Item>>(c, "details", nDetails)) for (const v of Object.values(p.data ?? {})) read.set(v.id, v);
  for (const p of await readParts<Record<string, Item>>(c, "lookup", nLookup)) {
    lookupErrors += p.errors;
    for (const v of Object.values(p.data ?? {})) { read.set(v.id, v); lookups++; }
  }
  // a mostly failed lookup is not a result: stop before anything is saved
  if (lookupErrors > Math.max(5, 0.2 * (lookups + lookupErrors)))
    throw new Error(`lookup: ${lookupErrors} of ${lookups + lookupErrors} detail pages failed (${firstError.msg ?? "no message"})`);
  const catalog = await loadCatalog(c.store);
  for (const v of read.values()) catalog.set(v.id, { ...noDesc(v), seen: catalog.get(v.id)?.seen ?? c.day, read: c.day });
  const won = (c.wins ?? []).flatMap((id) => read.get(id) ?? []);
  // for D1 (scripts/d1.ts): one whose name no longer has the term is in no other file of the day
  if (won.length) await putJson(c.store, `runs/${c.day}/wins.json`, Object.fromEntries(won.map((x) => [x.id, x.users])));
  const own = (c.mine ?? []).flatMap((id) => read.get(id) ?? []);
  // for D1 as well, in a file scan.yml does not commit: nothing that is kept says that somebody has an extension on their list
  if (own.length) await putJson(c.store, `runs/${c.day}/mine.json`, Object.fromEntries(own.map((x) => [x.id, x.users])));
  // what left the store today, as far as the catalog knew it (it leaves the catalog too)
  // the whole store is known since the backfill, so a big extension that leaves is seen whenever the scan read it
  const full = await loadFull(c.store);
  const gone: Item[] = [];
  for (const i of ((await c.store.getText(tmp(c, "gone.txt"))) ?? "").split("\n").filter(Boolean)) {
    const x = catalog.get(i) ?? full.get(i);
    if (!x) continue;
    if ((x.users ?? 0) >= GAP.minUsers) gone.push(SLIM(x));
    catalog.delete(i);
  }
  pruneCatalog(catalog, c.day, t.now);
  await putJson(c.store, CATALOG, Object.fromEntries([...catalog].sort((a, b) => (a[0] < b[0] ? -1 : 1))));
  // what was read today, and the recent enough readings of the rest (findTerms kept them)
  const kept = await getJson<Record<string, Item>>(c.store, tmp(c, "kept.json"), {});
  const items: Record<string, Item> = {};
  for (const ids of Object.values(t.match)) for (const i of ids) { const x = read.get(i) ?? kept[i]; if (x) items[i] = x; }
  const ev: Evidence = { day: c.day, now: t.now, base: { ...base, checkErrors: lookupErrors }, cats, terms: t.terms, match: t.match, capped: t.capped, items,
    ...(gone.length ? { gone } : {}) };
  await putJson(c.store, `runs/${c.day}/evidence.json`, ev);
  return { lookups, lookupErrors, catalog: catalog.size, items: Object.keys(items).length, gone: gone.length };
}

// ---------------------------------------------------------------- report

/** The statistics of every term, from the day's evidence plus the optional extra source. */
export function stats(ev: Evidence, extra: Record<string, Item[]> = {}): Stat[] {
  return ev.terms.map((q) => {
    const its = new Map<string, Item>();
    for (const i of ev.match[q] ?? []) if (ev.items[i]) its.set(i, ev.items[i]);
    for (const x of extra[q.toLowerCase()] ?? []) if (!its.has(x.id)) its.set(x.id, x);
    const s = stat(q, [...its.values()], ev.now);
    s.rows = s.rows.map(({ id, name, users, age, rel, reln, site, pub }) => ({ id, name, users, age, rel, reln, site, pub }));
    return s;
  });
}

/** Judge the day from runs/<day>/evidence.json (and extra/<day>.json when it exists) and write every result file. */
export async function report(c: Ctx) {
  const ev = await getJson<Evidence | null>(c.store, `runs/${c.day}/evidence.json`, null);
  if (!ev) throw new Error(`no evidence for ${c.day}: run the scan first`);
  const extra = await loadExtra(c.store, c.day);
  const out = stats(ev, extra);
  const { cats } = ev;
  out.sort((a, b) => Number(a.big_rel > 0) - Number(b.big_rel > 0) || b.new_users - a.new_users);
  const verdicts = judgeAll(out);
  const gaps = findGaps(ev, out);
  const go = verdicts.filter((v) => v.verdict === "GO");
  const watch = verdicts.filter((v) => v.verdict === "WATCH");
  const meta: DayMeta = { ...ev.base, checked: out.length, go: go.length, watch: watch.length,
    skip: verdicts.length - go.length - watch.length, top: (go[0] ?? watch[0])?.term ?? "",
    extra: ev.terms.filter((q) => extra[q.toLowerCase()]?.length).length };
  const byTerm = new Map(out.map((s) => [s.q, s]));
  const R = `runs/${c.day}/`;
  const st = c.store;

  const rep = [["term", "relevant_on_page1", "max_users_relevant", "n_10k_plus", "new_120d", "new_users_total", "new_max_users", "newest_age_days", "top_new_examples"]];
  for (const s of out) {
    const nw = entrants(s);
    rep.push([s.q, s.n_rel, s.max_rel, s.big_rel, s.n_new, s.new_users, s.new_max, nw.length ? Math.min(...nw.map((r) => r.age!)) : "",
      nw.slice(0, 3).map((r) => `${r.name.slice(0, 50)} (${r.users}, ${r.age}d)`).join(" | ")] as unknown as string[]);
  }
  await st.putText(R + "report.csv", csv(rep), "text/csv; charset=utf-8");
  await st.putText(R + "judged.csv", csv([COLS, ...verdicts.map((v) => COLS.map((k) => v[k]))]), "text/csv; charset=utf-8");
  const cell = (x: unknown) => String(x).replaceAll("|", "/");
  const md = [`# New-term scan ${c.day}`, "",
    `New ids since last snapshot: ${meta.new} (details read: ${meta.fresh}). Terms checked: ${out.length}. GO: ${go.length}, WATCH: ${watch.length}, SKIP: ${meta.skip}.`, "",
    "| verdict | score | term | why | leader |", "| --- | --- | --- | --- | --- |",
    ...[...go, ...watch].slice(0, 30).map((v) => `| ${v.verdict} | ${v.score} | ${cell(v.term)} | ${cell(v.reasons)} | ${cell(v.leader)} |`)];
  if (!go.length && !watch.length) md.push("| - | - | nothing passed today | | |");
  await st.putText(R + "summary.md", md.join("\n") + "\n", "text/markdown; charset=utf-8");
  const newIds = await st.getText(tmp(c, "new.txt"));
  if (newIds !== null) await st.putText(R + "new.txt", newIds);
  const goneIds = await st.getText(tmp(c, "gone.txt"));
  if (goneIds !== null) await st.putText(R + "gone.txt", goneIds);

  const shown = [...go, ...watch, ...verdicts.filter((v) => v.verdict === "SKIP").slice(0, 30)];
  const ents: DayData["entrants"] = {};
  for (const v of [...go, ...watch]) {
    const s = byTerm.get(v.term);
    if (s) ents[v.term] = entrants(s).slice(0, 12).map((r) => ({ name: r.name.slice(0, 80), users: r.users, age: r.age! }));
  }
  await putJson(st, R + "gaps.json", gaps);
  const vOf = new Map(verdicts.map((v) => [v.term, v]));
  const briefs: Record<string, Brief> = {};
  for (const s of out) briefs[s.q] = makeBrief(s, ev.items, vOf.get(s.q)!, ev.now);
  await putJson(st, R + "briefs.json", briefs);
  await putJson(st, R + "day.json", { day: c.day, meta, cats, verdicts: shown, entrants: ents, gaps } satisfies DayData);

  // indexes for the overview and the trends page
  const days = await getJson<Record<string, DayMeta>>(st, "index/days.json", {});
  days[c.day] = meta;
  const keep = Object.keys(days).sort().slice(-SCAN.trendDays);
  await putJson(st, "index/days.json", Object.fromEntries(keep.map((d) => [d, days[d]])));
  const idx = await getJson<TermIndex>(st, "index/terms.json", {});
  for (const byDay of Object.values(idx)) delete byDay[c.day]; // a re-run replaces the day
  const vmap = new Map(verdicts.map((v) => [v.term, v]));
  for (const s of out) {
    const e = entrants(s);
    const v = vmap.get(s.q);
    (idx[s.q] ??= {})[c.day] = [e.length, e.reduce((a, r) => a + r.users, 0), e[0]?.users ?? 0, s.big_rel, (v?.verdict ?? "S")[0], v?.score ?? 0, v?.rule ?? J.rule];
  }
  const keepSet = new Set(keep);
  const pruned: TermIndex = {};
  for (const [t, ds] of Object.entries(idx)) {
    const kept = Object.fromEntries(Object.entries(ds).filter(([d]) => keepSet.has(d)));
    if (Object.keys(kept).length) pruned[t] = kept;
  }
  await putJson(st, "index/terms.json", pruned);
  await putJson(st, "index/payoff.json", payoff(out, c.day));
  await putJson(st, "latest.json", { ...meta, day: c.day, finished: Math.floor(Date.now() / 1000) });
  return meta;
}

/**
 * The replay of the past year (replay.ts) from the whole store as it is today: index/replay.json, and
 * index/payoff.json from it, a year of waves where the day's own waves are a few dozen. Skipped (the day's
 * table stays) when there is no backfill.
 */
export async function replayYear(c: Ctx) {
  const full = await loadFull(c.store);
  if (!full.size) return { skipped: "no backfill" };
  const snap = parseSnapshot((await c.store.getText(`snap/${c.day}.txt`)) ?? "");
  const items = [...full.values()].filter((x) => !snap.size || snap.has(x.id));
  const r = replay(items, c.day);
  await putJson(c.store, "index/replay.json", r);
  await putJson(c.store, "index/payoff.json", { ...r.payoff, from: r.from });
  return { extensions: items.length, terms: r.terms, leaders: r.leaders, late: r.late, base: r.base };
}

/** Mark today's snapshot complete, keep two snapshots and 30 days of runs, drop scratch files. */
export async function finish(c: Ctx) {
  const st = c.store;
  await st.putText("snap/LATEST", c.day);
  const snaps = (await st.list("snap/")).filter((k) => k.endsWith(".txt")).sort();
  const oldSnaps = snaps.filter((k) => k < `snap/${c.day}.txt`).slice(0, -1);
  const cutoff = new Date(Date.now() - SCAN.keepRunsDays * 864e5).toISOString().slice(0, 10);
  const oldRuns = (await st.list("runs/")).filter((k) => k.split("/")[1] < cutoff);
  const oldExtra = (await st.list("extra/")).filter((k) => k.split("/")[1] < cutoff);
  await st.delete([...oldSnaps, ...oldRuns, ...oldExtra, ...(await st.list(`tmp/${c.run}/`))]);
  return { droppedSnapshots: oldSnaps.length, droppedRunFiles: oldRuns.length };
}
