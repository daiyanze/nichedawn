/**
 * Is today's scan to be trusted? Three checks, none of which reads the results' meaning:
 *
 *  - sentinels (before anything is fetched): a few old, famous extensions whose launch date and publisher
 *    never change. The parser finds its fields by their place in the store's data (cws.ts), so a redesign
 *    would not fail: it would write wrong numbers. If the sentinels do not read as known, the scan stops.
 *  - the sitemap (in pipeline.ts, diff): a list much shorter than yesterday's is a partial answer, and
 *    everything missing from it would count as delisted. The scan stops.
 *  - the day (after the results are written): whether anything was new, how many pages failed, and whether
 *    the store refused the re-read. The results are kept; runs/<day>/health.json lists the problems and the workflow fails on
 *    them, which is how the owner hears about it.
 */
import type { Item } from "./types";

export interface Sentinel {
  id: string;
  name: string;
  /** launch time, seconds since the epoch, as the store gave it on 2026-12-20 */
  created: number;
  /** publisher id */
  pub: string;
}

export const SENTINELS: Sentinel[] = [
  { id: "nngceckbapebfimnlniiiahkandclblb", name: "Bitwarden", created: 1474694768, pub: "u941d7546c76ba2f4a7f919aefabeede7" },
  { id: "ddkjiahejlhfcafbddmgiahcphecmpfh", name: "uBlock Origin Lite", created: 1662642625, pub: "ufe0f3876bd6843cc72ff1855cf4a2cab" },
  { id: "aapbdbdomjkkjkaonfhkkikfgjllcleb", name: "Google Translate", created: 1259870952, pub: "uc77a46432ba442ccaebb2848b9daa5f8" },
  { id: "kbfnbcaeplbcioakkpcpgfkobkghlhen", name: "Grammarly", created: 1350901021, pub: "u7431803589585a11dd7aea578e1005d0" },
  { id: "fcoeoabgfenejglbffodgkkbkcdhcgfn", name: "Claude", created: 1753993513, pub: "u308d63ea0533efcf7ba778ad42da7390" },
  { id: "hdokiejnpimakedhajhdlcegeplioahd", name: "LastPass", created: 1259352378, pub: "ua2f4c4da5fe3f1f898ce33aae8e1c869" },
];

export const HEALTH = {
  /** this many sentinels must read as known (one may leave the store or change hands without stopping the scan) */
  minSentinels: 4,
  /** every sentinel has far more users than this; fewer means the user count is read from the wrong place */
  sentinelUsers: 1_000_000,
  /** the sitemap may shrink by this share in a day; more is a partial list */
  maxShrink: 0.05,
  /** it may grow by this share before the day is flagged */
  maxGrowth: 0.05,
  /** share of pages that may fail in one kind of fetch */
  maxErrorRate: 0.1,
  /** below this many pages a rate says nothing */
  minPages: 50,
};

/** What is wrong with one sentinel as parsed (`got` is undefined when the page had no record of it). */
export function sentinelFaults(s: Sentinel, got: Item | undefined): string[] {
  if (!got) return ["no record in the page"];
  const out: string[] = [];
  if (!got.name?.toLowerCase().includes(s.name.toLowerCase())) out.push(`name "${got.name}"`);
  if (got.created !== s.created) out.push(`created ${got.created}, expected ${s.created}`);
  if (typeof got.users !== "number" || got.users < HEALTH.sentinelUsers) out.push(`users ${got.users}`);
  if (typeof got.updated !== "number" || got.updated < s.created) out.push(`updated ${got.updated}`);
  if (got.pub?.id !== s.pub) out.push(`publisher ${got.pub?.id ?? "none"}, expected ${s.pub}`);
  if (typeof got.cat !== "string" || !got.cat) out.push("no category");
  return out;
}

export interface SentinelResult {
  id: string;
  name: string;
  /** why the page could not be fetched; absent when it was */
  fetchError?: string;
  faults: string[];
}

/** null when enough sentinels read as known; otherwise why the scan must not go on. */
export function sentinelVerdict(results: SentinelResult[], min = HEALTH.minSentinels): string | null {
  const good = results.filter((r) => !r.fetchError && !r.faults.length).length;
  if (good >= Math.min(min, results.length)) return null;
  const unread = results.filter((r) => r.fetchError), wrong = results.filter((r) => !r.fetchError && r.faults.length);
  const what = wrong.length >= unread.length
    ? `the store's page format seems to have changed (${wrong.map((r) => `${r.name}: ${r.faults.join(", ")}`).join("; ")})`
    : `the store is not answering (${unread.map((r) => `${r.name}: ${r.fetchError}`).join("; ")})`;
  return `sentinel check failed, ${good} of ${results.length} read as known: ${what}`;
}

/** Why a sitemap of `ids` extensions after one of `prev` cannot be right, or null. */
export function shrinkFault(ids: number, prev: number): string | null {
  return prev > 0 && ids < prev * (1 - HEALTH.maxShrink) ? `the sitemap lists ${ids} extensions, ${prev - ids} fewer than the previous snapshot (${prev}): a partial list` : null;
}

export interface DayCounts {
  ids: number;
  /** extensions in the previous snapshot; 0 when there is none */
  prevIds: number;
  /** extensions listed today and not in the previous snapshot */
  new: number;
  /** pages asked for and pages that failed, per kind of fetch */
  details: { pages: number; errors: number };
  lookups: { pages: number; errors: number };
  refresh: { pages: number; read: number; errors: number; stopped?: string };
}
export interface Health {
  day: string;
  ok: boolean;
  problems: string[];
  /** worth knowing, not worth an alarm */
  notes: string[];
  counts: DayCounts;
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** The day's problems, from its counts. */
export function dayHealth(day: string, c: DayCounts): Health {
  const problems: string[] = [], notes: string[] = [];
  if (c.prevIds > 0 && c.ids > c.prevIds * (1 + HEALTH.maxGrowth)) problems.push(`the sitemap grew from ${c.prevIds} to ${c.ids} extensions in one step`);
  // every day has hundreds of new extensions: none means the store's list was still the previous one
  if (c.prevIds > 0 && c.new === 0) problems.push("no new extensions: the sitemap was still the previous day's, they will be counted with the next scan (run this one again the same day to count them now)");
  const rate = (what: string, pages: number, errors: number) => {
    if (pages >= HEALTH.minPages && errors / pages > HEALTH.maxErrorRate) problems.push(`${what}: ${errors} of ${pages} pages failed (${pct(errors / pages)})`);
  };
  rate("new extensions", c.details.pages, c.details.errors);
  rate("term checks", c.lookups.pages, c.lookups.errors);
  const r = c.refresh;
  // pages tried = read + failed (the rest were not reached, or the store shows no listing for them)
  rate("re-read", r.read + r.errors, r.errors);
  if (r.stopped?.includes("pages failed")) problems.push(`the store refused the re-read (${r.stopped}); ${r.read} of ${r.pages} pages were read`);
  else if (r.stopped) notes.push(`the re-read stopped early (${r.stopped}); ${r.read} of ${r.pages} pages were read`);
  return { day, ok: !problems.length, problems, notes, counts: c };
}
