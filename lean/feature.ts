/**
 * What a large app needs to stay in order: pages loaded only when used, features that register themselves,
 * and failures kept inside the page they happen on.
 *
 *   lazy(() => import("./terms"), "termsPage")    a page whose code is downloaded the first time it is opened
 *                                                 (and when a link to it is pointed at)
 *   defineFeature({ name, routes, prefetch, palette, go })
 *                                                 one block of the app: its pages, the files they read, its
 *                                                 palette entries and its g-keys, in one file
 *   combine(features)                             the routes, prefetch, palette and keys of all of them, for
 *                                                 startRouter, createPalette and startKeys
 *
 * A route can be a page alone, or { page, loading, error }: loading is drawn when the page takes longer than
 * loadingDelay (default 400 ms) to draw itself; error replaces the app-wide onError for that page.
 */
import type { Page, PageCtx } from "./router";
import type { PaletteItem } from "./ui/palette";
import type { ReadsCtx } from "./pages";

export interface RouteDef {
  page: Page;
  /** Drawn in the outlet when the page is slow (a skeleton, "Loading…"). Return HTML. */
  loading?: (ctx: PageCtx) => unknown;
  /** Drawn when the page fails, instead of the app-wide one. */
  error?: (err: unknown, ctx: PageCtx) => void;
  /** The files the page will read, from an address pointed at: read with the page's code before the click. */
  reads?: (ctx: ReadsCtx) => string[] | undefined;
}
export type RouteEntry = Page | RouteDef;
export const routeDef = (r: RouteEntry): RouteDef => (typeof r === "function" ? { page: r } : r);

/** A page whose code failed to download: usually a new version was deployed while the tab was open. */
export class ChunkError extends Error {
  constructor(cause: unknown) {
    super(`This page could not be downloaded (${cause}). The site may have been updated: reload to get the new version.`);
    this.name = "ChunkError";
  }
}

export type LazyPage = Page & { preload: () => Promise<unknown> };

/**
 * A page from a module that is downloaded when first needed. The bundler puts the module (and whatever only it
 * uses) in its own file. preload() starts the download early; the router calls it when a link is pointed at.
 */
export function lazy<M, K extends keyof M>(load: () => Promise<M>, name: K): LazyPage {
  let mod: Promise<M> | null = null;
  const preload = () => (mod ??= load().catch((e) => { mod = null; throw new ChunkError(e); }));
  const page = (async (ctx: PageCtx) => {
    const m = await preload();
    // left while its code was downloading: draw nothing
    ctx.signal?.throwIfAborted();
    return (m[name] as unknown as Page)(ctx);
  }) as LazyPage;
  page.preload = preload;
  return page;
}

export interface Feature {
  /** For error messages and the palette's group, e.g. "Settings". */
  name: string;
  /** [pattern, page or { page, loading, error }], in order. */
  routes?: [string, RouteEntry][];
  /** The files a page of this feature reads, from its address; nothing for addresses that are not its own. */
  prefetch?: (url: URL) => string[] | undefined;
  /** Palette entries for what was typed ("" when nothing). */
  palette?: (query: string) => PaletteItem[];
  /** g then a letter: the letter and what it does. */
  go?: Record<string, () => void>;
}

/** Type-checks a feature; it is a plain object. */
export const defineFeature = (f: Feature) => f;

/**
 * The parts of every feature put together. A pattern or a g-key claimed twice is an error found at start-up,
 * not a page that silently never shows.
 */
export function combine(features: Feature[]) {
  const routes: [string, RouteEntry][] = [], go: Record<string, () => void> = {};
  const owner = new Map<string, string>();
  const claim = (what: string, by: string) => {
    if (owner.has(what)) throw new Error(`${what} is claimed by both ${owner.get(what)} and ${by}`);
    owner.set(what, by);
  };
  for (const f of features) {
    for (const r of f.routes ?? []) { claim(`route ${r[0]}`, f.name); routes.push(r); }
    for (const [k, run] of Object.entries(f.go ?? {})) { claim(`key g ${k}`, f.name); go[k] = run; }
  }
  return {
    routes,
    go,
    prefetch: (url: URL) => features.flatMap((f) => f.prefetch?.(url) ?? []),
    palette: (q: string) => features.flatMap((f) => f.palette?.(q) ?? []),
  };
}
