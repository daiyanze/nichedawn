/**
 * The links to the page with the prices. The build writes them into the footers, the sitemap and llms.txt as a comment, since
 * it cannot know whether Pro is sold: that is decided at /app/admin/pro. The Worker makes them real while it is (isSelling in pro.ts)
 * and takes them out while it is not. A page that did not pass here shows none.
 */
export const onlySelling = (text: string) => `<!--selling ${text}-->`;
export const withSelling = (text: string, open: boolean) => text.replace(/<!--selling ([\s\S]*?)-->(\n?)/g, (_, t: string, end: string) => (open ? t + end : ""));
