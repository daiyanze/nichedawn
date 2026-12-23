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
 * - A page left before it finished drawing is cancelled: ctx.signal aborts, a Loader made with
 *   { signal: pageSignal } rejects the reads it was waiting on, and nothing it does afterwards reaches the screen
 *   (its errors, its effects, the scroll). So a slow page cannot land on top of the one clicked after it.
 * - A link with #part lands on that part of the page once it is drawn.
 *
 * - With base ("/app"), the app lives under that folder of the site: pages and routes go on writing addresses
 *   from their own root ("/terms"), and the router puts the base in front of every link, form and address it or
 *   the page writes to the address bar. ctx.path and here() are the address inside the app.
 *
 * The server must answer every unknown address with index.html (Cloudflare assets:
 * "not_found_handling": "single-page-application"), so a reload or a shared link lands on the right page.
 */
import { isAppLink, stripBase, watchBase, withBase } from "./links";
import { matchRoute, type Params, type Route } from "./routes";
import { openScope } from "./reactive";
import { routeDef, type RouteDef, type RouteEntry } from "./feature";
import { isNotFound } from "./pages";

export interface PageCtx {
  /** Named parts of the address (routes.ts). */
  params: Params;
  /** The query string, parsed. */
  query: URLSearchParams;
  /** The full path and query, as in the address bar. */
  path: string;
  /** Aborts when this page is left before it has finished drawing: pass it to fetch(), or check it after an await. */
  signal: AbortSignal;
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
  /** Asked at each click on a link of the app: true loads the page whole from the server (a new version is up) instead of drawing it here. */
  whole?: () => boolean;
  /** Where the first page is scrolled to once it is drawn. Default 0. */
  startAt?: number;
  /** Runs before every page is drawn: mark the current nav link, close menus, rewrite an old address. */
  before?: (ctx: PageCtx) => void;
  /** Asked before a page is drawn (it may wait): gives another page to draw in its place, e.g. a login, or nothing. */
  guard?: (ctx: PageCtx) => Page | undefined | Promise<Page | undefined>;
  /** The folder of the site the app lives under, e.g. "/app". Default: the site's root. */
  base?: string;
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

/** The signal of the page being drawn right now, if one is: a Loader made with { signal: pageSignal } ties its reads to it. */
let drawing: AbortSignal | undefined;
export const pageSignal = () => drawing;

/** True for the error a cancelled page's read or fetch rejects with: it is not a failure, nothing to show. */
export const isAbort = (e: unknown) => e instanceof Error && e.name === "AbortError" || e instanceof DOMException && e.name === "AbortError";

/** The app's router once it runs, for the dev server (hot.ts). */
export const running: { router?: Router } = {};

export function startRouter(o: RouterOptions): Router {
  const { outlet } = o, scroller = o.scroller ?? outlet;
  const panel = o.panel ?? outlet.parentElement ?? outlet;
  const busyClass = o.busyClass ?? "busy", busyDelay = o.busyDelay ?? 150;
  const routes: Route<RouteDef>[] = o.routes.map(([pattern, page]) => ({ pattern, page: routeDef(page) }));
  const fail = (e: unknown, ctx: PageCtx) => {
    if (o.onError) o.onError(e, ctx);
    else outlet.textContent = `Could not load this page: ${e instanceof Error ? e.message : e}`;
  };
  const base = o.base ?? "";
  /** The real address for one written inside the app. */
  const real = (href: string) => withBase(href, base, o.serverPaths);
  const here = () => stripBase(location.pathname, base) + location.search;
  if (base) {
    watchBase(base, o.serverPaths);
    // a page that writes its own address (a filter kept in the query) writes it from the app's root too
    for (const k of ["pushState", "replaceState"] as const) {
      const was = history[k].bind(history);
      history[k] = (state, unused, url) => was(state, unused, typeof url === "string" ? real(url) : url);
    }
  }
  /** Puts the part named by the address's #hash in view; false when there is none on the page. */
  const toHash = () => {
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* used as written */ }
    const t = id ? document.getElementById(id) : null;
    t?.scrollIntoView();
    return !!t;
  };
  const scrolls = new Map<string, number>();
  let current = here(), moves = 0;
  const scrollPos = () => scroller.scrollTop || scrollY;
  const scrollBoth = (y: number) => { scrollTo(0, y); scroller.scrollTop = y; };

  /** Stops the effects (reactive.ts) the page on screen made: called once the next page has drawn. */
  let stopPage = () => {};

  let nav: AbortController | null = null;

  async function draw() {
    // the page still drawing, if any, is cancelled: this one replaces it
    nav?.abort();
    const ctl = (nav = new AbortController()), left = () => ctl.signal.aborted;
    const ctx: PageCtx = { params: {}, query: new URLSearchParams(location.search), path: here(), signal: ctl.signal };
    let route: RouteDef | undefined;
    try {
      o.before?.(ctx);
      // before() may have rewritten the address
      ctx.query = new URLSearchParams(location.search);
      ctx.path = here();
      const m = matchRoute(routes, stripBase(location.pathname, base));
      route = m?.page ?? (o.notFound ? { page: o.notFound } : undefined);
      ctx.params = m?.params ?? {};
      const instead = await o.guard?.(ctx);
      if (left()) return;
      if (instead) route = { page: instead };
      const [stop, close] = openScope();
      const r = route;
      // read when it fires: a page file's loading is known once its code is in
      const slow = r && setTimeout(() => { const l = r.loading; if (l && !left()) { const v = l(ctx); if (v instanceof Node) outlet.replaceChildren(v); else outlet.innerHTML = String(v); } }, o.loadingDelay ?? 400);
      drawing = ctl.signal;
      try {
        await r?.page(ctx);
      } finally {
        if (drawing === ctl.signal) drawing = undefined;
        if (slow) clearTimeout(slow);
        close();
        // a page left half-drawn stops what it made; the page on screen keeps its own
        if (left()) stop();
        else { stopPage(); stopPage = stop; }
      }
    } catch (e) {
      if (left() || isAbort(e)) return;
      // the page found that its address names nothing: the app's notFound page instead
      if (isNotFound(e) && o.notFound) {
        try { await o.notFound(ctx); } catch (e2) { if (!left() && !isAbort(e2)) fail(e2, ctx); }
        return;
      }
      // the failure stays inside this page: its own error view, else the app's; the rest of the app keeps working
      if (route?.error) { try { route.error(e, ctx); } catch { fail(e, ctx); } } else fail(e, ctx);
    } finally {
      if (nav === ctl) nav = null;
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
    else if (!y && location.hash) toHash();
  }

  function go(href: string) {
    scrolls.set(here(), scrollPos());
    history.pushState(null, "", real(href));
    current = here();
    show(0);
  }

  // a cancelled page's reads that nobody awaited are not errors
  addEventListener("unhandledrejection", (e) => { if (isAbort((e as PromiseRejectionEvent).reason)) e.preventDefault(); });

  document.addEventListener("click", (e) => {
    if (e.defaultPrevented) return;
    const a = linkAt(e.target);
    // a link written before the base was put on it (drawn this instant) still counts as the app's
    if (a) a.pathname = new URL(real(a.pathname), location.origin).pathname;
    if (a && base && a.pathname !== base && !a.pathname.startsWith(base + "/")) return;
    if (!a || !isAppLink({ ...a, modified: e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0 }, location, o.serverPaths)) return;
    // the link is a real address: the browser follows it by itself
    if (o.whole?.()) return;
    e.preventDefault();
    go(a.pathname + a.search + a.hash);
  });

  document.addEventListener("pointerover", (e) => {
    const a = e.pointerType !== "touch" && linkAt(e.target);
    if (!a || a.origin !== location.origin || a.target) return;
    const url = new URL(stripBase(a.pathname, base) + a.search, location.origin);
    const read = (files: Iterable<string> | undefined) => { for (const f of files ?? []) o.load?.(f).catch(() => { /* the page reports it when opened */ }); };
    // a lazy page's code, then the files its reads() names; and the files the app's prefetch names
    const m = matchRoute(routes, url.pathname), def = m?.page;
    const preload = (def?.page as { preload?: () => Promise<unknown> } | undefined)?.preload;
    (preload ? preload() : Promise.resolve())
      .then(() => read(def?.reads?.({ url, params: m!.params, query: url.searchParams })))
      .catch(() => { /* reported when opened */ });
    read(o.prefetch?.(url));
  });

  // Back and Forward: the page left is remembered, the page returned to is put where it was
  addEventListener("popstate", () => {
    // only the #hash changed (a link to a part of this page, or Back over one): the page stays, the part comes into view
    if (here() === current) { toHash(); return; }
    scrolls.set(current, scrollPos());
    current = here();
    show(scrolls.get(current) ?? 0);
  });

  show(o.startAt ?? 0);
  return (running.router = { go, here, refresh: () => show(scrollPos()) });
}

/** The link an event happened in: an HTML <a href> or an SVG one (a bar in a chart), its address resolved. */
function linkAt(t: EventTarget | null) {
  const a = t instanceof Element ? t.closest("a[href]") : null;
  if (!a) return null;
  // an <a> inside an <svg> (told by its namespace, which works where SVGAElement is missing) keeps its address in href.baseVal
  const svg = a.namespaceURI === "http://www.w3.org/2000/svg" ? (a as SVGAElement) : null;
  try {
    const { origin, pathname, search, hash } = new URL(svg ? svg.href.baseVal : (a as HTMLAnchorElement).href, location.href);
    return { origin, pathname, search, hash, target: svg ? svg.target.baseVal : (a as HTMLAnchorElement).target, download: a.hasAttribute("download") };
  } catch {
    return null;
  }
}
