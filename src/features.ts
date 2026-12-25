/**
 * What the site is made of, feature by feature: which addresses are a use of one, which ones read a data file, and which
 * pages belong to one. usage.ts counts by it, rules.ts opens, closes and limits by it, and the app asks it which page to
 * put a login in front of. Shared by the Worker and the pages: no imports but types.
 */
import type { Feature } from "./me";

/** The answers only one feature asks for: each is one use of it. */
const USES: Record<string, Feature> = {
  "/api/check": "check", "/api/items": "search", "/api/item": "extension", "/api/board": "lists", "/api/dev": "publisher", "/api/devs": "publisher", "/api/ports": "ports", "/api/sites": "sites", "/api/sites/here": "here", "/api/item/here": "beside",
  "/api/signals": "signals", "/api/follow": "following", "/api/mine": "mine", "/api/listing": "listing", "/api/name": "names", "/api/compare": "compare", "/feed.xml": "feed", "/follow.xml": "feed",
  // every opened term page asks this once; the rest of what it reads is shared with other pages
  "/api/stores": "term",
  // each page of a list is a use, in every list alike: opening it, turning a page, another order, another filter
  "/api/terms": "terms",
  "/api/today": "today", "/data/record.json": "record", "/api/replay": "replay", "/api/week": "reports",
};
const DAY_FILE = /^\/data\/runs\/[\d-]+\/([\w-]+\.\w+)$/;

/** Every term with its readings: the pages ask for the part they show (index.ts). */
const READINGS = "/data/index/terms.json";
/** What the files page and a day's page only link to: taking one is a download, however it is asked for. */
const TAKEN = ["judged.csv", "report.csv", "new.csv", "new.txt", "gaps.json", "summary.md"];

/** In the order the admin's page lists them. */
export const FEATURES: Feature[] = ["today", "check", "term", "terms", "extension", "compare", "mine", "listing", "names", "search", "lists", "publisher", "sites", "here", "beside", "ports", "signals", "reports", "record", "replay", "following", "feed", "weekly", "download", "mcp"];

/** The feature a request is one use of, if any. MCP is counted by the tool call instead (index.ts). */
export function useAt(req: Request, url: URL): Feature | null {
  const path = url.pathname;
  // the pages read files of /data/ themselves; one opened from a link is somebody taking the file
  if (path.startsWith("/data/") && req.headers.get("Sec-Fetch-Mode") === "navigate") return "download";
  // one extension and what is like it, to pick the others from: nothing is compared yet
  if (path === "/api/compare" && !url.searchParams.get("ids")?.includes(",")) return null;
  const file = DAY_FILE.exec(path)?.[1];
  if (path === READINGS || path.startsWith("/data/export/") || (file && TAKEN.includes(file))) return "download";
  if (file === "day.json") return "reports";
  return Object.hasOwn(USES, path) ? USES[path] : null;
}

/** Data files read by more than one feature, or that are no use by themselves: open to whoever may use one of these. */
const FILES: Record<string, Feature[]> = {
  // part of an extension's page, whose use /api/item already counts
  "/api/firefox": ["extension"],
  // the parts the pages show of the files that nobody gets whole (index.ts)
  "/api/term": ["term"],
  "/api/marks": ["today"],
  "/api/readings": ["following"],
  "/api/suggest": ["following"],
  // part of My extensions, whose use /api/mine already counts
  "/api/mine/alike": ["mine"],
  // the sites that begin with what is typed on Sites: names alone
  "/api/sites/like": ["sites"],
  // the numbers a draft is checked by in the browser: nothing is compared yet
  "/api/listing/set": ["listing"],
  // the terms alone, which the public pages list as well
  "/api/names": ["today", "terms", "term", "following", "reports"],
  "/data/index/days.json": FEATURES,
  [READINGS]: ["download"],
  "/data/index/payoff.json": ["term", "record"],
  "/api/alerts": ["feed", "download"],
  "/data/feed.json": ["download"],
};
const DAY_FILES: Record<string, Feature[]> = { "day.json": ["reports", "download"] };

/** The features an address belongs to. None: it stays closed to whoever is not logged in (gate.ts). */
export function featuresOf(path: string): Feature[] {
  if (path === "/mcp") return ["mcp"];
  if (Object.hasOwn(USES, path)) return [USES[path]];
  if (Object.hasOwn(FILES, path)) return FILES[path];
  const file = DAY_FILE.exec(path)?.[1];
  if (file) return Object.hasOwn(DAY_FILES, file) ? DAY_FILES[file] : TAKEN.includes(file) ? ["download"] : [];
  return path.startsWith("/data/export/") ? ["download"] : [];
}

/** Every extension's id and the day of its last update, nothing more: the browser extension compares a person's own with it on their computer. */
const LISTED = "/data/listed.bin";
/**
 * Files the scan and the Worker keep for themselves: the store's whole name list with its numbers (names/), a day's raw readings, people's
 * lists. They lie beside the ones for the pages, so a new file is closed until it is named above. An address with a "%" is none of
 * ours, and the file store would read it as another one.
 */
export const internal = (path: string) => /%|\\|\/\//.test(path) || (path.startsWith("/data/") && path !== LISTED && !featuresOf(path).length);

/** The answers made of rows about extensions, picked by whoever asks: asked often enough they add up to the whole store, so their rows are counted (rules.ts). */
const ROWS = new Set(["/api/board", "/api/items", "/api/item", "/api/item/here", "/api/compare", "/api/dev", "/api/devs", "/api/signals", "/api/today", "/api/replay", "/api/week", "/api/alerts", "/api/follow", "/api/firefox", "/api/stores", "/api/term", "/api/name", "/api/sites", "/api/sites/here", "/follow.xml"]);
export const givesRows = (path: string) => ROWS.has(path) || isDay(path);
/** One day of the scan: the page shows all of it. */
export const isDay = (path: string) => DAY_FILE.exec(path)?.[1] === "day.json";
/** The features made of lists that page. In these credits go on past a free account's rows and terms of a day too, to those of Pro (index.ts). */
export const PAGED = new Set<Feature>(["lists", "terms", "publisher", "sites", "ports", "signals"]);
/** The tools of the MCP server that tell about one term, counted like a term on the site (seen.ts). */
export const TERM_TOOLS = new Set(["get_term", "get_brief"]);
/** What each tool of the MCP server belongs to. One that is not here only says which days there are. */
export const TOOL_OF: Record<string, Feature> = {
  get_day: "reports", get_week: "reports", get_term: "term", get_brief: "term", get_record: "record", get_alerts: "feed", find_extension: "search",
  get_store_activity: "lists", list_extensions: "lists", get_extension: "extension", compare_extensions: "compare", get_other_stores: "ports", check_term: "check",
};
/** The rows of the tools of the MCP server. */
export const ROW_TOOLS = new Set(["find_extension", "get_store_activity", "list_extensions", "get_extension", "compare_extensions", "get_other_stores", "get_brief", "get_day", "get_week", "get_alerts"]);
/** The header an answer says its rows in, inside the Worker only. */
export const ROWS_HEADER = "X-Rows";
/** How many extensions an answer tells about: everything in it that carries an extension's id. */
export function rowsIn(v: unknown): number {
  if (!v || typeof v !== "object") return 0;
  let n = !Array.isArray(v) && /^[a-p]{32}$/.test(String((v as { id?: unknown }).id ?? "")) ? 1 : 0;
  for (const x of Object.values(v)) n += rowsIn(x);
  return n;
}

/** A page of the app (its address from the app's root), and the features it is for: open to whoever may use one of them. */
const PAGES: Record<string, Feature[]> = {
  "/": ["today"], "/check": ["check"], "/term": ["term"], "/terms": ["terms"], "/trends": ["terms"], "/item": ["extension"], "/compare": ["compare"], "/items": ["lists", "search"], "/store": ["lists"],
  "/dev": ["publisher"], "/devs": ["publisher"], "/ports": ["ports"], "/sites": ["sites"], "/signals": ["signals"], "/stats": ["reports"], "/week": ["reports"],
  "/record": ["record"], "/replay": ["replay"], "/following": ["following"], "/mine": ["mine"], "/mine/check": ["listing"], "/name": ["names"], "/export": ["download", "feed"], "/agent": ["mcp"],
};
export const pageFeatures = (path: string): Feature[] => (Object.hasOwn(PAGES, path) ? PAGES[path] : path.startsWith("/day/") ? ["reports"] : []);
