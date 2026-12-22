/** The features the site counts (src/usage.ts), in words. */
import type { Feature } from "../../src/me";

export const FEATURE: Record<Feature, string> = {
  check: "Instant checks", term: "Term pages", extension: "Extension pages", search: "Extension searches", lists: "Extension lists", publisher: "Publisher pages",
  ports: "Port gaps", signals: "Warning signs", following: "Following", feed: "Feed reads", download: "Files downloaded", mcp: "MCP calls",
};
