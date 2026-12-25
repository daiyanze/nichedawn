/** What the main switch of a feature takes away (src/switches.ts), in words, for the administrator who is about to press it. */
import type { Feature } from "../../src/me";
import { TOOL_OF } from "../../src/features";

/** The pages that close, by their names in the rail. */
const PAGES: Record<Feature, string[]> = {
  today: ["Today"], check: ["Check an idea"], term: ["The page of every term"], terms: ["Explore", "Compare"], extension: ["The page of every extension"], compare: ["Compare extensions"],
  mine: ["My extensions"], listing: ["Check a listing"], names: ["Check a name"], search: [], lists: [], publisher: ["Publishers"], sites: ["Extensions by website"], here: [], ports: ["Port gaps"], signals: ["Warning signs"],
  reports: ["The page of every scan day", "This week", "Scan log"], record: ["Track record"], replay: ["Replay"], following: ["Following"], feed: [], weekly: [], download: [], mcp: ["Agent"],
};
/** Parts of other pages, and what else ends. */
const ALSO: Record<Feature, string[]> = {
  today: ["The app opens on the next page of the list at the left"],
  check: ["The check for new terms in the Chrome extension", "Check the idea, in the search"],
  term: ["The public summary of every term, which search engines show", "What the Chrome extension says about a term"],
  terms: [],
  extension: ["The public summary of every extension, which search engines show"],
  compare: ["The Compare button on every extension", "The boxes to tick in the lists of extensions"],
  mine: ["New extensions like theirs, also in the scheduled mail", "The lists people made are kept"],
  listing: ["Two buttons on My extensions"],
  names: ["The links to it on Launch helper and Check a listing"],
  search: ["The search box on Extensions", "Search extensions for, in the search"],
  lists: ["The tabs and tables on Extensions"],
  publisher: [], sites: ["The tab By website on Extensions", "The links from the sites an extension asks for", "Extensions made for a website, in the search"], here: ["What the Chrome extension says about the website a person is on"], ports: [], signals: [], reports: [],
  record: ["The public page of the record, without a login"],
  replay: [],
  following: ["The Follow button on terms and extensions", "The feed of a person’s own list", "The lists people made are kept"],
  feed: ["Feed addresses people put in a reader stop answering", "The feed on the account page, on Following and on Alerts"],
  weekly: ["The scheduled mail to everybody who turned it on, and its place on the account page", "Who turned it on is kept"],
  download: ["The Downloads part of Alerts and data, which is then called Alerts"],
  mcp: ["AI apps people connected stop getting answers", "agent.md"],
};
export interface Touches { pages: string[]; tools: string[]; also: string[] }
/** The page called Extensions closes only with both of its features, and so does Alerts and data. */
const BOTH: [Feature, Feature, string][] = [["search", "lists", "Extensions"], ["feed", "download", "Alerts and data"]];

/** `off`: every feature that will be stopped once this is saved. */
export function touches(f: Feature, off: readonly Feature[]): Touches {
  const both = BOTH.filter(([a, b]) => (a === f && off.includes(b)) || (b === f && off.includes(a))).map(([, , name]) => name);
  return { pages: [...PAGES[f], ...both], tools: Object.keys(TOOL_OF).filter((t) => TOOL_OF[t] === f), also: ALSO[f] };
}
