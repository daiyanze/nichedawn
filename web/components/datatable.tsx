/**
 * A data table with paging, sorting by any column and a filter under each column head. The rows come from
 * `load`, which gets the view (order, page, filters) and answers one page: `askRows` asks the Worker for it. The view is kept in the address, so a sorted,
 * filtered table can be shared and comes back on Back. The rules are in tableview.ts.
 *
 * Written in JSX (lean/jsx-runtime.ts): the table is made once, and what changes is marked where it changes:
 * the rows, the sort marks, the "none match" line and the filter boxes each follow a signal.
 */
import { setQuery, signal, type Child, type Signal } from "../../lean";
import { Html } from "../../lean/jsx-runtime";
import { daysBetween, rangePicker, typedDay } from "./datepick";
import { drawBar } from "./pager";
import { TYPING_MS } from "./paged";
import { LIST } from "../../src/config";
import { ask } from "../lib/site";
import { ic } from "./icons";
import { firstDir, stepFor, viewFromUrl, viewToUrl, type Col, type Page, type TableOpts, type View } from "../lib/tableview";

export type { Col } from "../lib/tableview";

/** A `load` for a list of the Worker (src/lists.ts, src/boards.ts) at an address: the order, the page and the filters go with it. `got` sees each answer. */
export const askRows = <R, A extends Page<R> = Page<R>>(address: string, got?: (a: A) => void) => async (v: View): Promise<A> => {
  const p = new URLSearchParams({ order: v.order, dir: v.dir });
  if (v.page) p.set("page", String(v.page));
  for (const [k, x] of Object.entries(v.filter)) p.set(`f.${k}`, x);
  const a = await ask<A>(`${address}${address.includes("?") ? "&" : "?"}${p}`);
  got?.(a);
  return a;
};

/** A cell's content: JSX as it is, a string as the HTML it holds. */
const Cell = ({ v }: { v: string | { readonly nodeType: number } }) => (typeof v === "string" ? <Html html={v} /> : (v as Node));

/** A number box: empty or a number (commas allowed). */
const isNum = (x: string) => x === "" || Number.isFinite(Number(x.replace(/,/g, "")));
const clean = (x: string) => (isNum(x) ? x.replace(/,/g, "") : "");

/**
 * Draws the table into `host` and loads its first page. Returns `reload` for a page that changes what
 * `load` reads. `view` changes are written into the address with replaceState.
 */
export function dataTable<R>(host: HTMLElement, o: TableOpts<R>) {
  const view = viewFromUrl(new URLSearchParams(location.search), o.cols as Col<unknown>[], o.order, o.dir);
  if (o.startAt !== undefined && !new URLSearchParams(location.search).has("page")) view.page = Math.max(0, Math.floor(o.startAt / LIST.rows));
  const sortable = (c: Col<R>) => c.sort !== false;

  // what the page shows, as signals: each one redraws only the part that reads it
  const sort = signal({ order: view.order, dir: view.dir });
  const page = signal<Page<R> | null>(null);
  const busy = signal(false);
  const facets = signal<Page<R>["facets"]>(undefined);
  /** The text in each filter box; a number column has two, "<key>.0" (min) and "<key>.1" (max). */
  const boxes = new Map<string, Signal<string>>();
  const box = (key: string, start: string) => boxes.get(key) ?? boxes.set(key, signal(start)).get(key)!;
  const filtered = () => Object.values(view.filter).some(Boolean);

  const save = () => {
    setQuery(viewToUrl(view, new URLSearchParams(location.search), o.order, o.dir));
  };
  const redraw = () => { save(); void draw(); };

  const resort = (c: Col<R>) => {
    if (view.order === c.key) view.dir = view.dir === "asc" ? "desc" : "asc";
    else { view.order = c.key; view.dir = firstDir(c.type); }
    view.page = 0;
    redraw();
  };

  // Typing waits for a short pause before the rows are asked for again; a menu answers at once.
  let timer = 0;
  const setFilter = (key: string, v: string, now: boolean) => {
    if ((view.filter[key] ?? "") === v) return;
    if (v) view.filter[key] = v; else delete view.filter[key];
    view.page = 0;
    clearTimeout(timer);
    if (now) redraw(); else timer = window.setTimeout(redraw, TYPING_MS);
  };

  // ---------------------------------------------------------------- the parts

  const Head = ({ col }: { col: Col<R> }) =>
    sortable(col) ? (
      <th
        class={{ sort: true, n: col.num }}
        data-k={col.key}
        tabindex={0}
        aria-sort={() => (sort.value.order === col.key ? (sort.value.dir === "asc" ? "ascending" : "descending") : "none")}
        onClick={() => resort(col)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); resort(col); } }}
      >
        {col.label}
      </th>
    ) : (
      <th class={{ n: col.num }} data-k={col.key}>{col.label}</th>
    );

  const TextFilter = ({ col, label }: { col: Col<R>; label: string }) => {
    const v = box(col.key, view.filter[col.key] ?? "");
    return (
      <input type="search" value={v} placeholder="Filter" aria-label={`Filter ${label}`} autocomplete="off"
        onInput={(e) => { v.value = e.currentTarget.value; setFilter(col.key, v.value.trim(), false); }} />
    );
  };

  const RangeFilter = ({ col, label }: { col: Col<R>; label: string }) => {
    const [lo0 = "", hi0 = ""] = (view.filter[col.key] ?? "").split("..");
    const lo = box(`${col.key}.0`, lo0), hi = box(`${col.key}.1`, hi0);
    const changed = () => {
      const a = clean(lo.value.trim()), b = clean(hi.value.trim());
      setFilter(col.key, a || b ? `${a}..${b}` : "", false);
    };
    // ▲ ▼ beside the box, and the arrow keys in it, move the number by a step that suits its size
    const nudge = (s: Signal<string>, k: number) => {
      const v = Number(clean(s.value.trim()) || 0);
      s.value = String(Math.max(0, v + k * stepFor(v)));
      changed();
    };
    const End = ({ s, end }: { s: Signal<string>; end: "min" | "max" }) => (
      <span class="num">
        <input type="search" value={s} placeholder={end} aria-label={`${label}, ${end}`} inputmode="numeric" autocomplete="off"
          aria-invalid={() => !isNum(s.value.trim())}
          onInput={(e) => { s.value = e.currentTarget.value; changed(); }}
          onKeyDown={(e) => { const k = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0; if (k) { e.preventDefault(); nudge(s, k); } }} />
        <span class="spin">
          <button type="button" tabindex="-1" aria-label={`${label}, ${end}, up`} onClick={() => nudge(s, 1)}><Html html={ic("up")} /></button>
          <button type="button" tabindex="-1" aria-label={`${label}, ${end}, down`} onClick={() => nudge(s, -1)}><Html html={ic("down")} /></button>
        </span>
      </span>
    );
    return <span class="rng"><End s={lo} end="min" /><End s={hi} end="max" /></span>;
  };

  const ChoiceFilter = ({ col, label }: { col: Col<R>; label: string }) => {
    const v = box(col.key, view.filter[col.key] ?? "");
    const name = (x: string) => col.choice?.(x) ?? x;
    // the choices arrive with the first page (facets); until then only the one in the address
    const options = () => {
      const list = facets.value?.[col.key];
      const cur = v.value;
      if (!list) return [<option value="">All</option>, cur ? <option value={cur} selected>{name(cur)}</option> : null];
      const all = list.some(([x]) => x === cur) || !cur ? list : [[cur, 0] as [string, number], ...list];
      return [<option value="">All</option>, ...all.map(([x, n]) => <option value={x} selected={x === cur}>{name(x)}{n ? ` (${n.toLocaleString("en-US")})` : ""}</option>)];
    };
    return (
      <select aria-label={`Filter ${label}`} ref={(sel) => {
        // the menu drawn for the select (lean/ui/select.ts) reads the options again on change
        facets.subscribe(() => queueMicrotask(() => sel.dispatchEvent(new Event("change", { bubbles: true }))));
      }} onChange={(e) => { v.value = e.currentTarget.value; setFilter(col.key, v.value, true); }}>
        {options}
      </select>
    );
  };

  /** A day column: one pill that opens the site's range picker, with shortcuts and two boxes to type the days. */
  const today = new Date().toISOString().slice(0, 10);
  const pickers: { set(f: string, t: string): void }[] = [];
  const DateFilter = ({ col, label }: { col: Col<R>; label: string }) => (
    <span ref={(el) => {
      const [lo = "", hi = ""] = (view.filter[col.key] ?? "").split("..");
      const [first, last] = col.range ?? ["2009-01-01", today];
      pickers.push(rangePicker(el, {
        days: daysBetween(first, last), free: true, fixed: true, typed: true, any: "Any date", label,
        from: typedDay(lo, false) ?? "", to: typedDay(hi, true) ?? "", presets: [["Last 7 days", 7], ["Last 30 days", 30], ["Last 90 days", 90]],
        onPick: (f, t) => setFilter(col.key, f || t ? `${f}..${t}` : "", true),
      }));
    }} />
  );

  const Filter = ({ col }: { col: Col<R> }) => {
    const label = col.label || col.key;
    const kinds: Record<string, typeof TextFilter> = { text: TextFilter, num: RangeFilter, cat: ChoiceFilter, date: DateFilter };
    const Kind = col.type ? kinds[col.type] : undefined;
    return <th data-k={col.key} class={{ n: col.num }}>{Kind ? <Kind col={col} label={label} /> : null}</th>;
  };

  const clearAll = () => {
    view.filter = {};
    view.page = 0;
    for (const s of boxes.values()) s.value = "";
    pickers.forEach((p) => p.set("", ""));
    redraw();
  };

  let bar!: HTMLDivElement;
  host.replaceChildren(
    <div class={`card scroll dt ${o.cls ?? ""}`}>
      <table>
        <thead>
          <tr>{o.cols.map((c) => <Head col={c} />)}</tr>
          <tr class="dtf">{o.cols.map((c) => <Filter col={c} />)}</tr>
        </thead>
        <tbody class={() => ({ busy: busy.value })}>
          {() => { const top = o.top?.value; return top ? <tr class="dttop" data-skip><td colspan={o.cols.length}>{top as Node}</td></tr> : null; }}
          {() => page.value?.rows.map((r) => (
            <tr class={{ hit: !!o.mark?.(r) }}>{o.cols.map((c) => <td data-k={c.key} class={{ n: c.num }}><Cell v={c.cell(r)} /></td>)}</tr>
          ))}
        </tbody>
      </table>
      <p class="meta dt-none" hidden={() => (page.value?.matched ?? 1) > 0}>
        {o.empty}{" "}
        <button type="button" class="linkbtn" hidden={() => page.value !== null && !filtered()} onClick={clearAll}>Clear filters</button>
      </p>
    </div>,
    <div ref={(el) => (bar = el)} />,
  );

  // ---------------------------------------------------------------- loading a page of rows

  let seq = 0, scrolled = false;
  async function draw() {
    const mine = ++seq;
    sort.value = { order: view.order, dir: view.dir };
    busy.value = true;
    let p: Page<R>;
    try {
      p = await o.load({ ...view, filter: { ...view.filter } });
    } catch (e) {
      if (mine === seq) busy.value = false;
      throw e;
    }
    if (mine !== seq) return;
    busy.value = false;
    view.page = p.page;
    page.value = p;
    drawBar(bar, p.matched, p.page, (n) => { view.page = n; redraw(); });
    if (p.facets && !facets.peek()) facets.value = p.facets;
    o.loaded?.(p, filtered());
    // the first load of a table opened at a row: bring that row into view
    if (o.mark && !scrolled) {
      scrolled = true;
      queueMicrotask(() => host.querySelector("tr.hit")?.scrollIntoView({ block: "center" }));
    }
  }

  return { ready: draw(), reload: () => { view.page = 0; return draw(); } };
}
