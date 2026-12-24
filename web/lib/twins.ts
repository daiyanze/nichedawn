/**
 * The public pages that have a Chinese twin at an address of its own, for the links that lead to them. No DOM in this
 * file: the build uses it for the plain pages (src/blog.ts), the browser for a page read in Chinese (web/shell/i18n.ts).
 */

/** The status page as the footers link to it: a site of its own, whose Chinese page is at /zh. */
export const STATUS_LINK = "https://status.nichedawn.com";

/** The Chinese address of a link to a public page; any other link as it is. A blog post may exist in English only, so only the blog's list is led over. */
export function zhHref(href: string): string {
  if (href === "/blog") return "/blog/zh";
  if (href === STATUS_LINK) return `${href}/zh`;
  if (href === "/" || href.startsWith("/#")) return `/zh${href.slice(1)}`;
  return href.replace(/^\/(legal|manual|record|weekly|report|pricing)(?!\/zh(?:[/?#]|$))(?=[/?#]|$)/, "/$1/zh");
}
