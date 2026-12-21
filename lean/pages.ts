/**
 * Pages by file (convention routing): one file per address under a pages folder, and a generated list of
 * routes made from the file names by fsroutes.ts. No route is written by hand.
 *
 *   pages/index.ts          /
 *   pages/terms.ts          /terms
 *   pages/day/[day].ts      /day/:day             params.day
 *   pages/docs/index.ts     /docs
 *   pages/[...rest].ts      /:rest(.*)            everything left over, slashes included
 *   pages/_parts.ts         (a name starting with _ is not a page: code the pages there share)
 *
 * A page file exports the page as default, and may export:
 *
 *   reads(ctx)      the files the page will read, from its address: read when a link to it is pointed at
 *   loading(ctx)    drawn when the page is slow to draw itself (a skeleton): a node (JSX) or an HTML string
 *   error(e, ctx)   its own error view, instead of the app's
 *
 * Each page's code is downloaded the first time it is opened, or when a link to it is pointed at. A page that
 * finds its address names nothing (a day with no scan) calls notFound(): the app's notFound page is drawn.
 */
import { lazy, type LazyPage, type RouteDef } from "./feature";
import type { Page, PageCtx } from "./router";
import type { Params } from "./routes";

/** What reads() is given: the address pointed at, its named parts and its query. */
export interface ReadsCtx { url: URL; params: Params; query: URLSearchParams }

export interface PageModule {
  default: Page;
  reads?: (ctx: ReadsCtx) => string[] | undefined;
  loading?: (ctx: PageCtx) => unknown;
  error?: (err: unknown, ctx: PageCtx) => void;
}

/** A route from a page file, downloaded when needed. loading, error and reads come from the file once it is in. */
export function pageRoute(load: () => Promise<PageModule>): RouteDef & { page: LazyPage } {
  let mod: PageModule | undefined;
  const page = lazy(() => load().then((m) => (mod = m)), "default");
  return {
    page,
    get loading() { return mod?.loading; },
    get error() { return mod?.error; },
    reads: (c) => mod?.reads?.(c),
  };
}

/** Thrown by notFound(): the router draws its notFound page in place of this one. */
export class NotFound extends Error {
  constructor() { super("Not found"); this.name = "NotFound"; }
}
/** The address matched a page file but names nothing that exists: draw the app's notFound page instead. */
export function notFound(): never { throw new NotFound(); }
export const isNotFound = (e: unknown) => e instanceof Error && e.name === "NotFound";
