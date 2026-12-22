/**
 * Change the address bar for a change of view on the same page (a filter, a tab, a sort, a search): no new entry in
 * the history, no page load, and the router's state for this entry (where it was scrolled to) kept.
 *
 *   setQuery({ view: "chart" })              the query is now view=chart: path and #hash stay
 *   setQuery(params, "/terms")               another path of the app, written from its root as links are
 *   setParam("m", null)                      one value changed or taken out, the rest kept
 *   rewrite("/method/scoring")               a whole new address
 *
 * Empty values (null, undefined, "") are left out, and an empty query leaves no "?".
 */
export type Query = URLSearchParams | Record<string, string | number | null | undefined>;

export function rewrite(href: string | URL): void {
  history.replaceState(history.state, "", href);
}

export function setQuery(q: Query, path = location.pathname): void {
  const p = q instanceof URLSearchParams ? q : new URLSearchParams();
  if (!(q instanceof URLSearchParams)) for (const [k, v] of Object.entries(q)) if (v != null && v !== "") p.set(k, String(v));
  const s = p.toString();
  rewrite(path + (s ? `?${s}` : "") + location.hash);
}

export function setParam(name: string, value: string | number | null | undefined): void {
  const p = new URLSearchParams(location.search);
  if (value == null || value === "") p.delete(name); else p.set(name, String(value));
  setQuery(p);
}
