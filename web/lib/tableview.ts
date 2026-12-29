/**
 * The rules of a data table that need no page: its columns and view, the view in the address, the filters,
 * and sorting and paging rows (src/lists.ts does it in the Worker). datatable.ts draws the table.
 *
 * Filters: a text column takes words its value holds; a number or a day column takes a smallest and a
 * largest value, either left empty (a day can be 2026, 2026-12 or 2026-12-05); a column of choices is a menu.
 */
import { pageOf } from "./model";

export type ColType = "text" | "num" | "date" | "cat";

export interface Col<R> {
  key: string;
  label: string;
  /** how it filters; none: no filter */
  type?: ColType;
  /** right-aligned */
  num?: boolean;
  /** false: the column cannot be sorted */
  sort?: boolean;
  /** a day column: the first and last day its calendar offers (default: the store's first year to today) */
  range?: [string, string];
  /** what the cell shows: JSX (a DOM node), or an HTML string. Typed without the DOM, so the Worker's tests can read this file. */
  cell: (r: R) => string | { readonly nodeType: number };
  /** the value sorted and filtered on, for `localRows` */
  value?: (r: R) => string | number | null;
  /** the words shown for a value of a column of choices */
  choice?: (v: string) => string;
}

export interface View {
  order: string;
  dir: "asc" | "desc";
  page: number;
  filter: Record<string, string>;
}

export interface Page<R> {
  rows: R[];
  /** rows that pass the filters, on every page */
  matched: number;
  /** the page shown, from 0 (a page past the end comes back as the last page) */
  page: number;
  facets?: Record<string, [string, number][]>;
}

export interface TableOpts<R> {
  /** a class for the table's card: how its cells, named by data-k, are laid out on a phone (app.css) */
  cls?: string;
  cols: Col<R>[];
  /** the order when the address gives none */
  order: string;
  dir: "asc" | "desc";
  load: (v: View) => Promise<Page<R>>;
  /** after each load: how many rows match, and whether a filter is set */
  loaded?: (p: Page<R>, filtered: boolean) => void;
  /** what the table says when no row passes the filters */
  empty: string;
  /** the row (counted from 0) to open the table at when the address names no page: its page is shown first */
  startAt?: number;
  /** rows to mark (and scroll to on the first load), such as the extension a link came from */
  mark?: (r: R) => boolean;
  /** A row over the others that is none of them: not sorted, filtered or counted. The content of its one cell, once there is any. */
  top?: { readonly value: object | null };
}

export const DAY = /^\d{4}(-\d{2}(-\d{2})?)?$/;
export const firstDir = (t?: ColType) => (t === "text" || t === "cat" ? "asc" : "desc");

/** The view in the address: ?order=users&dir=asc&page=2&f.name=pdf&f.users=100..5000 (page counted from 1). */
export function viewFromUrl(p: URLSearchParams, cols: Col<unknown>[], order: string, dir: "asc" | "desc"): View {
  const keys = new Set(cols.filter((c) => c.sort !== false).map((c) => c.key));
  const o = p.get("order");
  const filter: Record<string, string> = {};
  for (const c of cols) { const v = p.get(`f.${c.key}`); if (c.type && v) filter[c.key] = v; }
  return {
    order: o && keys.has(o) ? o : order,
    dir: o && keys.has(o) ? (p.get("dir") === "asc" ? "asc" : "desc") : dir,
    page: Math.max(0, (Number(p.get("page")) || 1) - 1),
    filter,
  };
}

/** Writes the view into `p`, leaving out what is the default. */
export function viewToUrl(v: View, p: URLSearchParams, order: string, dir: "asc" | "desc") {
  for (const k of [...p.keys()]) if (k.startsWith("f.") || k === "order" || k === "dir" || k === "page") p.delete(k);
  if (v.order !== order || v.dir !== dir) { p.set("order", v.order); p.set("dir", v.dir); }
  if (v.page) p.set("page", String(v.page + 1));
  for (const [k, x] of Object.entries(v.filter)) if (x) p.set(`f.${k}`, x);
  return p;
}

/** Does `x` pass the filter `f` of a column of type `t`? The same rules the Worker follows in SQL. */
export function passes(t: ColType, f: string, x: string | number | null): boolean {
  const value = f.trim();
  if (!value) return true;
  if (x === null || x === undefined || x === "") return false;
  if (t === "text") return String(x).toLowerCase().includes(value.toLowerCase());
  if (t === "cat") return String(x) === value;
  const [lo = "", hi = ""] = value.split("..").map((s) => s.trim());
  if (t === "num") {
    const n = Number(x);
    return (lo === "" || !Number.isFinite(Number(lo)) || n >= Number(lo)) && (hi === "" || !Number.isFinite(Number(hi)) || n <= Number(hi));
  }
  const s = String(x);
  return (!DAY.test(lo) || s >= lo) && (!DAY.test(hi) || s.slice(0, hi.length) <= hi);
}

/** Filters, sorts and pages rows that are all at hand. */
export function localRows<R>(rows: R[], cols: Col<R>[], tie?: (a: R, b: R) => number) {
  const byKey = new Map(cols.map((c) => [c.key, c]));
  const facets: Record<string, [string, number][]> = {};
  for (const c of cols) if (c.type === "cat" && c.value) {
    const n = new Map<string, number>();
    for (const r of rows) { const v = c.value(r); if (v !== null && v !== "") n.set(String(v), (n.get(String(v)) ?? 0) + 1); }
    facets[c.key] = [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  }
  return async (v: View, size: number): Promise<Page<R>> => {
    let out = rows.filter((r) => Object.entries(v.filter).every(([k, f]) => { const c = byKey.get(k); return !c?.type || !c.value || passes(c.type, f, c.value(r)); }));
    const c = byKey.get(v.order);
    if (c?.value) {
      const val = c.value, s = v.dir === "asc" ? 1 : -1;
      out = [...out].sort((a, b) => {
        const A = val(a), B = val(b);
        // a row with no value goes last, whichever way the column is sorted
        if (A === null || A === "" || B === null || B === "") return Number(A === null || A === "") - Number(B === null || B === "") || (tie?.(a, b) ?? 0);
        return (A < B ? -1 : A > B ? 1 : 0) * s || (tie?.(a, b) ?? 0);
      });
    }
    const p = pageOf(out.length, v.page, size);
    return { rows: out.slice(p.from, p.to), matched: out.length, page: p.page, facets };
  };
}


/** How far ▲ ▼ in a number filter move it: 1 below 100, then one unit of the second digit (1,234 moves by 100). */
export const stepFor = (v: number) => (Math.abs(v) < 100 ? 1 : 10 ** (Math.floor(Math.log10(Math.abs(v))) - 1));
