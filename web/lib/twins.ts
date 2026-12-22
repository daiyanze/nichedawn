/**
 * The public pages that have a Chinese twin at an address of its own, for the links that lead to them. No DOM in this
 * file: the build uses it for the plain pages (src/blog.ts), the browser for a page read in Chinese (web/shell/i18n.ts).
 */

/** The Chinese address of a link to a public page; any other link as it is. A blog post may exist in English only, so only the blog's list is led over. */
export function zhHref(href: string): string {
  if (href === "/blog") return "/blog/zh";
  if (href === "/" || href.startsWith("/#")) return `/zh${href.slice(1)}`;
  return href.replace(/^\/(legal|manual|record|weekly)(?!\/zh(?:[/?#]|$))(?=[/?#]|$)/, "/$1/zh");
}
