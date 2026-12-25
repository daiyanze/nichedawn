/** The features the site counts (src/usage.ts), in words. */
import type { Feature } from "../../src/me";

export const FEATURE: Record<Feature, string> = {
  today: "Today", terms: "Keyword lists", reports: "Scan reports", record: "Track record", replay: "Replay",
  check: "Instant checks", term: "Term pages", extension: "Extension pages", compare: "Comparisons of extensions", mine: "My extensions", listing: "Listing checks", names: "Name checks", search: "Extension searches", lists: "Extension lists", publisher: "Publisher pages",
  sites: "Website lookups", here: "Websites in the Chrome extension", beside: "Extensions in the Chrome extension", ports: "Port gaps", signals: "Warning signs", following: "Following", feed: "Feed reads", weekly: "Scheduled mail", download: "Files downloaded", mcp: "MCP calls",
};
