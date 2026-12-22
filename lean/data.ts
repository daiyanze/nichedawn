/**
 * Reading JSON once. Every address is fetched at most once while its answer is good: the page that asks
 * second gets the same promise. A failed read is not kept, so the next ask tries again (a file fetched early on
 * hover that failed does not break the page opened a moment later).
 *
 * createLoader({ signal: pageSignal }) ties each read to the page that asked for it (router.ts): when that page is
 * left before it has drawn, its waiting reads reject with an AbortError and it stops there. The file itself is
 * still read and kept for whoever asks next. Code that is not a page (a sidebar, the palette) passes
 * { signal: null } to stay out of that.
 *
 * maxAge (ms): an answer older than this is read again at the next ask, so a page left open overnight shows the
 * next day's data once it moves to another page. The server's own caching still applies (an unchanged file is a
 * short "not modified"). Without maxAge an answer is kept until clear().
 *
 * An answer that is not 2xx rejects with an HttpError (send.ts), whose status tells a 401 from a 404.
 */
import { answerOf } from "./send";

export interface Loader {
  /** The parsed JSON at url, fetched once and shared. signal: give up waiting when it aborts (null: never). */
  load<T>(url: string, opts?: { signal?: AbortSignal | null }): Promise<T>;
  /** Start reading these now and ignore failures: the page reports them when it asks for real. */
  prefetch(urls: Iterable<string>): void;
  /** Forget one address, or everything: the next load reads it again. */
  clear(url?: string): void;
}

const aborted = (s: AbortSignal) => s.reason instanceof Error ? s.reason : new DOMException("The page was left", "AbortError");

/** p, unless signal aborts first: then an AbortError. p itself goes on. */
function until<T>(p: Promise<T>, signal: AbortSignal | null | undefined): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(aborted(signal));
  return new Promise<T>((ok, no) => {
    const stop = () => no(aborted(signal));
    signal.addEventListener("abort", stop, { once: true });
    p.then((v) => { signal.removeEventListener("abort", stop); ok(v); }, (e) => { signal.removeEventListener("abort", stop); no(e); });
  });
}

export interface LoaderOptions {
  fetch?: (url: string) => Promise<Response>;
  signal?: () => AbortSignal | undefined;
  maxAge?: number;
  /** The clock, for tests. */
  now?: () => number;
}

export function createLoader(opts: LoaderOptions = {}): Loader {
  const get = opts.fetch ?? ((url: string) => fetch(url));
  const now = opts.now ?? Date.now, maxAge = opts.maxAge ?? Infinity;
  /** each answer with the time its read began */
  const cache = new Map<string, { p: Promise<unknown>; at: number }>();
  function load<T>(url: string, o: { signal?: AbortSignal | null } = {}): Promise<T> {
    return until(read<T>(url), o.signal === undefined ? opts.signal?.() : o.signal);
  }
  function read<T>(url: string): Promise<T> {
    const had = cache.get(url);
    if (had && now() - had.at < maxAge) return had.p as Promise<T>;
    const entry = {
      at: now(),
      p: get(url).then((r) => answerOf<unknown>(r, url)).catch((e) => {
        if (cache.get(url) === entry) cache.delete(url);
        throw e;
      }),
    };
    cache.set(url, entry);
    return entry.p as Promise<T>;
  }
  return {
    load,
    prefetch(urls) { for (const u of urls) read(u).catch(() => { /* reported when the page itself asks */ }); },
    clear(url) { if (url === undefined) cache.clear(); else cache.delete(url); },
  };
}
