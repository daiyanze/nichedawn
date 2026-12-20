/**
 * Reading JSON once. Every address is fetched at most once while its answer is good: the page that asks
 * second gets the same promise. A failed read is not kept, so the next ask tries again (a file fetched early on
 * hover that failed does not break the page opened a moment later).
 */
export interface Loader {
  /** The parsed JSON at url, fetched once and shared. */
  load<T>(url: string): Promise<T>;
  /** Start reading these now and ignore failures: the page reports them when it asks for real. */
  prefetch(urls: Iterable<string>): void;
  /** Forget one address, or everything: the next load reads it again. */
  clear(url?: string): void;
}

export function createLoader(opts: { fetch?: (url: string) => Promise<Response> } = {}): Loader {
  const get = opts.fetch ?? ((url: string) => fetch(url));
  const cache = new Map<string, Promise<unknown>>();
  function load<T>(url: string): Promise<T> {
    if (!cache.has(url))
      cache.set(url, get(url).then((r) => {
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
        return r.json();
      }).catch((e) => {
        cache.delete(url);
        throw e;
      }));
    return cache.get(url) as Promise<T>;
  }
  return {
    load,
    prefetch(urls) { for (const u of urls) load(u).catch(() => { /* reported when the page itself asks */ }); },
    clear(url) { if (url === undefined) cache.clear(); else cache.delete(url); },
  };
}
