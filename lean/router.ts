/**
 * The router: an app of many pages in one HTML file, with no page ever reloaded.
 *
 * - A click on a link inside the site is taken (links.ts says which): the address changes with
 *   history.pushState and the page for it is drawn into the outlet. Back and Forward redraw from popstate.
 * - The page on screen stays until the new one has drawn itself, so there is no blank moment. When that takes
 *   longer than busyDelay (150 ms), the busy class goes on the panel: lean.css draws a thin line along its top.
 * - Each address remembers where it was scrolled to when it was left; Back puts it there again.
 * - Pointing at a link starts reading the files that page needs (prefetch), so they are usually in by the click.
 * - Focus moves to the outlet, so the arrow keys and Space scroll the new page without a click first.
 *
 * The server must answer every unknown address with index.html (Cloudflare assets:
 * "not_found_handling": "single-page-application"), so a reload or a shared link lands on the right page.
 */
import { isAppLink } from "./links";
import { matchRoute, type Params, type Route } from "./routes";
import { openScope } from "./reactive";
import { routeDef, type RouteDef, type RouteEntry } from "./feature";

export interface PageCtx {
  /** Named parts of the address (routes.ts). */
  params: Params;
  /** The query string, parsed. */
  query: URLSearchParams;
  /** The full path and query, as in the address bar. */
  path: string;
}
export type Page = (ctx: PageCtx) => unknown | Promise<unknown>;

export interface RouterOptions {
  /** Where pages are drawn. It is also the element that scrolls, if it scrolls (else the window does), unless scroller is given. */
  outlet: HTMLElement;
  /** The element that scrolls, when it is not the outlet itself (the outlet sits in it with a footer below). Default: the outlet. */
  scroller?: HTMLElement;
  /** Takes the busy class while a slow page is on its way. Default: the outlet's parent. */
  panel?: HTMLElement;
  /** [pattern, page] in order; the first match wins. A page can be lazy() and can carry its own loading and error (feature.ts). */
  routes: [string, RouteEntry][];
  /** Drawn when no route matches. */
  notFound?: Page;
  /** Drawn when a page throws. Default: a line saying the page could not load. */
  onError?: (err: unknown, ctx: PageCtx) => void;
  /** Runs before every page is drawn: mark the current nav link, close menus, rewrite an old address. */
  before?: (ctx: PageCtx) => void;
  /** Addresses the server answers, never the router, e.g. /^\/(api|data)(\/|$)/. Files (.ext) always are. */
  serverPaths?: RegExp;
  /** The files a page will read, from its address alone: read when the pointer rests on a link to it. */
  prefetch?: (url: URL) => string[];
  /** Reads one prefetched file (a Loader's load). Prefetching needs both. */
  load?: (url: string) => Promise<unknown>;
  /** Ms before a route's loading view is drawn. Default 400. */
  loadingDelay?: number;
  /** Ms before the busy line shows. Default 150. */
  busyDelay?: number;
  /** Class put on the panel while busy. Default "busy". */
  busyClass?: string;
}

export interface Router {
  /** Move to an address inside the app, as a link would. */
  go(href: string): void;
  /** Draw the current address again, in place (after a change in the data, a language switch). */
  refresh(): Promise<void>;
  /** The path and query on screen. */
  here(): string;
}

export function startRouter(o: RouterOptions): Router {
  const { outlet } = o, scroller = o.scroller ?? outlet;
  const panel = o.panel ?? outlet.parentElement ?? outlet;
  const busyClass = o.busyClass ?? "busy", busyDelay = o.busyDelay ?? 150;
  const routes: Route<RouteDef>[] = o.routes.map(([pattern, page]) => ({ pattern, page: routeDef(page) }));
  const fail = (e: unknown, ctx: PageCtx) => {
    if (o.onError) o.onError(e, ctx);
    else outlet.textContent = `Could not load this page: ${e instanceof Error ? e.message : e}`;
  };
  const here = () => location.pathname + location.search;
  const scrolls = new Map<string, number>();
  let current = here(), moves = 0;
  const scrollPos = () => scroller.scrollTop || scrollY;
  const scrollBoth = (y: number) => { scrollTo(0, y); scroller.scrollTop = y; };

  /** Stops the effects (reactive.ts) the page on screen made: called once the next page has drawn. */
  let stopPage = () => {};

  let route: RouteDef | undefined;

  async function draw() {
    const ctx: PageCtx = { params: {}, query: new URLSearchParams(location.search), path: here() };
    try {
      o.before?.(ctx);
      // before() may have rewritten the address
      ctx.query = new URLSearchParams(location.search);
      ctx.path = here();
      const m = matchRoute(routes, location.pathname);
      route = m?.page ?? (o.notFound ? { page: o.notFound } : undefined);
      ctx.params = m?.params ?? {};
      const [stop, close] = openScope();
      const r = route, mine = moves;
      const slow = r?.loading && setTimeout(() => { if (mine === moves) outlet.innerHTML = String(r.loading!(ctx)); }, o.loadingDelay ?? 400);
      try {
        await r?.page(ctx);
      } finally {
        if (slow) clearTimeout(slow);
        close();
        stopPage();
        stopPage = stop;
      }
    } catch (e) {
      // the failure stays inside this page: its own error view, else the app's; the rest of the app keeps working
      if (route?.error) { try { route.error(e, ctx); } catch { fail(e, ctx); } } else fail(e, ctx);
    }
  }

  async function show(y: number) {
    const mine = ++moves;
    const busy = setTimeout(() => panel.classList.add(busyClass), busyDelay);
    // the scroll position is set the moment the new page lands in the outlet
    const landed = new MutationObserver(() => { landed.disconnect(); if (mine === moves) scrollBoth(y); });
    landed.observe(outlet, { childList: true });
    outlet.focus({ preventScroll: true });
    await draw();
    landed.disconnect();
    clearTimeout(busy);
    if (mine !== moves) return;
    panel.classList.remove(busyClass);
    // a page that fills in steps (a long table) is put at its place once it is whole
    if (y && scrollPos() !== y) scrollBoth(y);
  }

  function go(href: string) {
    scrolls.set(here(), scrollPos());
    history.pushState(null, "", href);
    current = here();
    show(0);
  }

  document.addEventListener("click", (e) => {
    if (e.defaultPrevented) return;
    const a = linkAt(e.target);
    if (!a || !isAppLink({ ...a, modified: e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0 }, location, o.serverPaths)) return;
    e.preventDefault();
    go(a.pathname + a.search);
  });

  document.addEventListener("pointerover", (e) => {
    const a = e.pointerType !== "touch" && linkAt(e.target);
    if (!a || a.origin !== location.origin || a.target) return;
    const url = new URL(a.pathname + a.search, location.origin);
    // a lazy page's code, and the files it reads
    (matchRoute(routes, url.pathname)?.page.page as { preload?: () => Promise<unknown> } | undefined)?.preload?.().catch(() => { /* reported when opened */ });
    for (const f of o.prefetch?.(url) ?? []) o.load?.(f).catch(() => { /* the page reports it when opened */ });
  });

  // Back and Forward: the page left is remembered, the page returned to is put where it was
  addEventListener("popstate", () => {
    scrolls.set(current, scrollPos());
    current = here();
    show(scrolls.get(current) ?? 0);
  });

  show(0);
  return { go, here, refresh: () => show(scrollPos()) };
}

/** The link an event happened in: an HTML <a href> or an SVG one (a bar in a chart), its address resolved. */
function linkAt(t: EventTarget | null) {
  const a = t instanceof Element ? t.closest("a[href]") : null;
  if (!a) return null;
  const svg = a instanceof SVGAElement;
  try {
    const { origin, pathname, search, hash } = new URL(svg ? a.href.baseVal : (a as HTMLAnchorElement).href, location.href);
    return { origin, pathname, search, hash, target: svg ? a.target.baseVal : (a as HTMLAnchorElement).target, download: a.hasAttribute("download") };
  } catch {
    return null;
  }
}
