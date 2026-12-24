/**
 * What the site is made of, feature by feature: which addresses are a use of one, which ones read a data file, and which
 * pages belong to one. usage.ts counts by it, rules.ts opens, closes and limits by it, and the app asks it which page to
 * put a login in front of. Shared by the Worker and the pages: no imports but types.
 */
import type { Feature } from "./me";

/** The answers only one feature asks for: each is one use of it. */
const USES: Record<string, Feature> = {
  "/api/check": "check", "/api/items": "search", "/api/item": "extension", "/api/board": "lists", "/api/dev": "publisher", "/api/ports": "ports",
  "/api/signals": "signals", "/api/follow": "following", "/api/mine": "mine", "/api/listing": "listing", "/feed.xml": "feed", "/follow.xml": "feed",
  // every opened term page asks this once; the rest of what it reads is shared with other pages
  "/api/stores": "term",
  "/data/today.json": "today", "/data/record.json": "record", "/data/index/replay.json": "replay", "/data/weekly.json": "reports",
};
const DAY_FILE = /^\/data\/runs\/[\d-]+\/([\w-]+\.\w+)$/;

/** What the files page and a day's page only link to: taking one is a download, however it is asked for. */
const TAKEN = ["report.csv", "new.csv", "new.txt", "gaps.json", "summary.md"];

/** In the order the admin's page lists them. */
export const FEATURES: Feature[] = ["today", "check", "term", "terms", "extension", "mine", "listing", "search", "lists", "publisher", "ports", "signals", "reports", "record", "replay", "following", "feed", "download", "mcp"];

/** The feature a request is one use of, if any. MCP is counted by the tool call instead (index.ts). */
export function useAt(req: Request, url: URL): Feature | null {
  const path = url.pathname;
  // the pages read files of /data/ themselves; one opened from a link is somebody taking the file
  if (path.startsWith("/data/") && req.headers.get("Sec-Fetch-Mode") === "navigate") return "download";
  // the lists of terms read the same files as Today, and say so
  if (path.startsWith("/data/") && url.searchParams.get("for") === "terms") return "terms";
  // every term with its latest numbers: only the lists of terms read it
  if (path === "/data/index/latest.csv") return "terms";
  const file = DAY_FILE.exec(path)?.[1];
  if (path.startsWith("/data/export/") || (file && TAKEN.includes(file))) return "download";
  if (file === "day.json") return "reports";
  return Object.hasOwn(USES, path) ? USES[path] : null;
}

/** Data files read by more than one feature, or that are no use by themselves: open to whoever may use one of these. */
const FILES: Record<string, Feature[]> = {
  // part of an extension's page, whose use /api/item already counts
  "/api/firefox": ["extension"],
  // a term page's and the side panel's part of the files that nobody gets whole (index.ts)
  "/api/term": ["term"],
  "/api/left": ["term"],
  "/data/index/days.json": FEATURES,
  "/data/index/terms.json": ["today", "terms", "term", "following", "reports", "download"],
  "/data/index/latest.csv": ["terms"],
  "/data/index/payoff.json": ["term", "record"],
  "/data/devs.json": ["publisher"],
  "/data/feed.json": ["feed", "download"],
};
const DAY_FILES: Record<string, Feature[]> = { "day.json": ["reports", "download"], "judged.csv": ["today", "terms", "term", "download"] };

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
const ROWS = new Set(["/api/board", "/api/items", "/api/item", "/api/dev", "/api/follow", "/api/firefox", "/api/stores", "/api/term", "/follow.xml"]);
export const givesRows = (path: string) => ROWS.has(path);
/** The same for the tools of the MCP server. */
export const ROW_TOOLS = new Set(["find_extension", "get_store_activity", "list_extensions", "get_extension", "get_other_stores", "get_brief"]);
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
  "/": ["today"], "/check": ["check"], "/term": ["term"], "/terms": ["terms"], "/trends": ["terms"], "/item": ["extension"], "/items": ["lists", "search"], "/store": ["lists"],
  "/dev": ["publisher"], "/devs": ["publisher"], "/ports": ["ports"], "/signals": ["signals"], "/stats": ["reports"], "/week": ["reports"],
  "/record": ["record"], "/replay": ["replay"], "/following": ["following"], "/mine": ["mine"], "/mine/check": ["listing"], "/export": ["download", "feed"], "/agent": ["mcp"],
};
export const pageFeatures = (path: string): Feature[] => (Object.hasOwn(PAGES, path) ? PAGES[path] : path.startsWith("/day/") ? ["reports"] : []);
