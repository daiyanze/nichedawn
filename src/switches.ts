/**
 * The main switch of each feature (/app/admin/features): a stopped one is there for nobody, administrators included, and nothing on the site
 * speaks of it. This file says what that means for an address, a link and a text. Shared by the Worker, the build and the pages: no imports
 * but types and features.ts. rules.ts keeps which ones are stopped, beside the numbers, so that starting one brings back what was set.
 *
 * A text that speaks of a feature is marked where it stands, in HTML and in Markdown alike:
 *   <!--on ports-->shown while Port gaps runs<!--/on-->      <!--on search|lists-->while one of the two does<!--/on-->
 *   <!--off download-->shown while downloads are stopped<!--/off-->
 * The build leaves the marks in, and the Worker takes them out with every answer (bySwitch). They may stand inside one another.
 */
import type { Feature } from "./me";
import { featuresOf, pageFeatures } from "./features";

const APP = "/app";
/** Pages outside the app that belong to a feature. */
const PLAIN: Record<string, Feature[]> = { "/record": ["record"], "/record/zh": ["record"], "/agent.md": ["mcp"], "/manual/explore": ["terms"], "/manual/zh/explore": ["terms"] };

/** Whether all of what an address is for is stopped. The path as the browser asks for it, without its query. */
export function stoppedPath(path: string, off: readonly Feature[]): boolean {
  if (!off.length) return false;
  // the feed of a person's list is a part of Following as well
  if (path === "/follow.xml" && off.includes("following")) return true;
  // the app's own address leads on to the first page there is (homeOf)
  if (path === APP || path === `${APP}/`) return false;
  const of = path.startsWith(`${APP}/`) ? pageFeatures(path.slice(APP.length).replace(/\/$/, "")) : Object.hasOwn(PLAIN, path) ? PLAIN[path] : featuresOf(path);
  return of.length > 0 && of.every((f) => off.includes(f));
}

/** The same for a link as it is written: with a query, or with the site's address in front. A view of Today is Today. */
export function stoppedHref(href: string, off: readonly Feature[], origin = ""): boolean {
  if (!off.length) return false;
  const h = origin && href.startsWith(origin) ? href.slice(origin.length) : href, path = h.replace(/[?#].*$/, "");
  if (!path.startsWith("/")) return false;
  if (stoppedPath(path, off)) return true;
  if (path === APP) return /[?&]view=/.test(h) && off.includes("today");
  // the page of the extensions is a list and a search, which are two features
  return path === `${APP}/items` && ((/[?&](b|at)=/.test(h) && off.includes("lists")) || (/[?&]q=/.test(h) && off.includes("search")));
}

/** Where /app leads: Today, or while that is stopped the first page of the rail that is not. */
export const homeOf = (off: readonly Feature[]): string => ["/", "/terms", "/week", "/check", "/items", "/signals", "/record"].find((p) => !pageFeatures(p).every((f) => off.includes(f))) ?? "/method";

// a mark in a title has been through the escaping of the page around it
const MARK = /(?:<!--|&lt;!--)(on|off) ([a-z|]+)(?:-->|--&gt;)\n?|(?:<!--|&lt;!--)\/(?:on|off)(?:-->|--&gt;)\n?/g;
/** A text without its marks and without what they keep back. */
export function bySwitch(text: string, off: readonly Feature[]): string {
  const open: boolean[] = [];
  let out = "", at = 0, shown = true;
  for (const m of text.matchAll(MARK)) {
    if (shown) out += text.slice(at, m.index);
    at = m.index + m[0].length;
    if (m[1]) {
      const all = m[2].split("|").every((f) => off.includes(f as Feature));
      open.push(shown);
      shown = shown && (m[1] === "on" ? !all : all);
    } else shown = open.pop() ?? true;
    // a mark alone on its line goes with the line; one inside a line leaves its break
    if (m[0].endsWith("\n") && shown && out && !out.endsWith("\n")) out += "\n";
  }
  return shown ? out + text.slice(at) : out;
}

/** A finished page without links to what is stopped: a row of a list that was only the link goes, a button goes, and in a sentence the words stay. */
export function withoutLinks(html: string, off: readonly Feature[], origin = ""): string {
  if (!off.length) return html;
  const dead = (tag: string) => { const h = / href="([^"]*)"/.exec(tag); return !!h && stoppedHref(h[1].replace(/&amp;/g, "&"), off, origin); };
  return html
    // a page of the manual that was about nothing else has no title left
    .replace(/<li><a\b[^>]*><\/a>(<p>[^<]*<\/p>)?<\/li>/g, "").replace(/<a class="(?:prev|next)"[^>]*><span>[^<]*<\/span><\/a>/g, "<i></i>")
    .replace(/^- \[\]\(.*\n/gm, "") // the same in llms.txt
    .replace(/<li>\s*(<a\b[^>]*>)[^<]*<\/a>\s*<\/li>\n?/g, (all, tag: string) => (dead(tag) ? "" : all))
    .replace(/(<a\b[^>]*>)([\s\S]*?)<\/a>/g, (all, tag: string, inner: string) => (!dead(tag) ? all : / class="[^"]*\bbtn\b/.test(tag) ? "" : inner));
}

/** The sitemap without the addresses of what is stopped. */
export const sitemapWithout = (xml: string, off: readonly Feature[], origin: string): string =>
  (off.length ? xml.replace(/<url><loc>([^<]*)<\/loc>[\s\S]*?<\/url>\n?/g, (all, loc: string) => (stoppedHref(loc.replace(/&amp;/g, "&"), off, origin) ? "" : all)) : xml);
