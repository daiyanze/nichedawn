/**
 * Matching an address to a page. A pattern is a path with named parts:
 *
 *   "/"                     only the root
 *   "/terms"                exactly /terms
 *   "/day/:day"             /day/anything-without-a-slash, as params.day
 *   "/day/:day(\\d{4}-\\d\\d-\\d\\d)"   the same, only when the part matches the pattern in brackets
 *
 * Parts are decoded. The first route that matches wins; none matching gives null.
 */
export type Params = Record<string, string>;
export interface Route<R> { pattern: string; page: R }
export interface Match<R> { page: R; params: Params }

const cache = new Map<string, { re: RegExp; names: string[] }>();

export function compile(pattern: string) {
  let hit = cache.get(pattern);
  if (hit) return hit;
  const names: string[] = [];
  const src = pattern.replace(/\/+$/, "").split("/").map((seg) => {
    const m = seg.match(/^:(\w+)(?:\((.+)\))?$/);
    if (!m) return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    names.push(m[1]);
    return `(${m[2] ?? "[^/]+"})`;
  }).join("/");
  hit = { re: new RegExp(`^${src || ""}/?$`), names };
  cache.set(pattern, hit);
  return hit;
}

export function matchRoute<R>(routes: readonly Route<R>[], pathname: string): Match<R> | null {
  for (const r of routes) {
    const { re, names } = compile(r.pattern);
    const m = pathname.match(re);
    if (!m) continue;
    const params: Params = {};
    names.forEach((n, i) => {
      try { params[n] = decodeURIComponent(m[i + 1]); } catch { params[n] = m[i + 1]; }
    });
    return { page: r.page, params };
  }
  return null;
}
