/**
 * Links that come and go with a switch: selling, to the page with the prices, and sponsoring, to the one for sponsors. The build
 * writes them into the footers, the sitemap and llms.txt as a comment, since it cannot know how the switch stands: that is
 * decided at /app/admin/pro and /app/admin/sponsors. The Worker makes them real while it is on (isSelling in pro.ts, isSponsoring
 * in sponsors.ts) and takes them out while it is not. A page that did not pass here shows none.
 */
const only = (what: string) => (text: string) => `<!--${what} ${text}-->`;
const shown = (what: string) => (text: string, open: boolean) => text.replace(new RegExp(`<!--${what} ([\\s\\S]*?)-->(\\n?)`, "g"), (_, t: string, end: string) => (open ? t + end : ""));
export const onlySelling = only("selling"), withSelling = shown("selling");
export const onlySponsoring = only("sponsoring"), withSponsoring = shown("sponsoring");
