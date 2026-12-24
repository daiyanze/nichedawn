/**
 * Where a link to an extension can be posted, and which kind goes there: a tracked one (/go/<code>, links.ts), whose clicks this site
 * counts, or the store's own address with a mark, where a redirect is not welcome. Shared by the Worker and the pages: no imports.
 */
export interface LinkPlace {
  /** stands in the database and in the marks: never change one */
  id: string;
  name: string;
  /** straight to the store: this place turns links that redirect down, or its readers do */
  direct?: true;
  /** the name is words, not a brand: it is translated */
  words?: true;
}

export const LINK_PLACES: LinkPlace[] = [
  { id: "x", name: "X" }, { id: "linkedin", name: "LinkedIn" }, { id: "youtube", name: "YouTube" }, { id: "discord", name: "Discord" },
  { id: "peerlist", name: "Peerlist Launchpad" }, { id: "devhunt", name: "DevHunt" }, { id: "indiehackers", name: "Indie Hackers" }, { id: "uneed", name: "Uneed" },
  { id: "site", name: "Your website", words: true }, { id: "mail", name: "E-mail or newsletter", words: true }, { id: "other", name: "Somewhere else", words: true },
  // Product Hunt's help says to leave link shorteners out (help.producthunt.com, "Build your product page", read 2026-12-24)
  { id: "producthunt", name: "Product Hunt", direct: true }, { id: "hn", name: "Show HN", direct: true }, { id: "reddit", name: "Reddit", direct: true },
  { id: "alternativeto", name: "AlternativeTo", direct: true }, { id: "v2ex", name: "V2EX 分享创造", direct: true }, { id: "appinn", name: "小众软件 发现频道", direct: true },
];
export const TRACKED = LINK_PLACES.filter((p) => !p.direct);
export const placeOf = (id: string) => LINK_PLACES.find((p) => p.id === id);

/** The extension's page in the store with marks its publisher finds again in the Chrome dashboard. That one groups views by campaign (developer.chrome.com/blog/cws-analytics-revamp), so the place stands there too. */
export const markedStore = (item: string, place: string) => `https://chromewebstore.google.com/detail/x/${item}?utm_source=${place}&utm_medium=launch&utm_campaign=${place}`;
/** A tracked link's address. */
export const trackedLink = (origin: string, code: string) => `${origin}/go/${code}`;
