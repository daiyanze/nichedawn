/**
 * Which links the router takes, and how links that leave the site are marked. The decision is a pure
 * function so it can be tested without a browser.
 */

/** What the router needs to know about one click on a link. */
export interface LinkClick {
  origin: string; pathname: string; search: string; hash: string;
  target: string; download: boolean;
  /** Cmd, Ctrl or Shift held, or not the main button: the browser's own meaning (new tab, new window) wins. */
  modified: boolean;
}

/**
 * True when the click is a move inside the app. Left to the browser: other sites, links with a target,
 * downloads, clicks with a modifier, a jump to an anchor on the same page, addresses the server answers
 * (serverPaths, e.g. /^\/(api|data)(\/|$)/), and files (anything ending in .ext).
 */
export function isAppLink(a: LinkClick, here: { origin: string; pathname: string; search: string }, serverPaths?: RegExp): boolean {
  if (a.origin !== here.origin || a.target || a.download || a.modified) return false;
  if (a.hash && a.pathname + a.search === here.pathname + here.search) return false;
  if (serverPaths?.test(a.pathname)) return false;
  return !/\.[a-z0-9]+$/i.test(a.pathname);
}

/** True when href leaves this site: another origin, over http or https. */
export function isExternal(href: string, origin: string) {
  try {
    const u = new URL(href, origin);
    return /^https?:$/.test(u.protocol) && u.origin !== origin;
  } catch {
    return false;
  }
}

/**
 * Every link under root that leaves the site opens in a new tab with the given rel (default
 * "nofollow noopener"). Call it on a page as it is drawn, or use watchExternal() once.
 */
export function markExternal(root: Element | Document, rel = "nofollow noopener") {
  const links = [...root.querySelectorAll("a[href]")];
  if (root instanceof Element && root.matches("a[href]")) links.push(root);
  for (const a of links) {
    if (!(a instanceof HTMLAnchorElement) || !isExternal(a.href, location.origin)) continue;
    a.target = "_blank";
    const set = new Set(a.rel.split(/\s+/).filter(Boolean));
    rel.split(" ").forEach((r) => set.add(r));
    a.rel = [...set].join(" ");
  }
}

/** markExternal on the whole document now, and on everything added to it later. */
export function watchExternal(rel?: string) {
  markExternal(document, rel);
  new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach((n) => { if (n instanceof Element) markExternal(n, rel); });
  }).observe(document.body, { childList: true, subtree: true });
}
