/**
 * Paging for the data tables: a table shows one page of rows, with a bar under it to move between pages. How many rows a page holds is
 * the same everywhere and nobody's choice (LIST.rows), since on most lists a page is one use of the day.
 */
import { LIST } from "../../src/config";
import { pageOf } from "../lib/model";

/** Draws the bar for `total` rows at page `page` (from 0). `go` gets the page asked for. */
export function drawBar(bar: HTMLElement, total: number, page: number, go: (page: number) => void) {
  const p = pageOf(total, page, LIST.rows);
  bar.className = "pager";
  // Nothing to page through: no bar.
  bar.hidden = total <= LIST.rows;
  if (bar.hidden) { bar.replaceChildren(); return p; }
  /** The button at place `at` (0 to 3) asks for page n. */
  const to = (n: number, at: number) => (e: Event) => {
    go(n);
    // still here: the page comes later (paged.ts, which sees to the keyboard then)
    if ((e.currentTarget as HTMLElement | null)?.isConnected) return;
    // The bar was drawn again: put the keyboard back on the same button, or on one that still works.
    const again = [...bar.querySelectorAll("button")];
    (again[at]?.disabled ? again.find((x) => !x.disabled) : again[at])?.focus();
  };
  const atStart = !p.page, atEnd = p.page >= p.pages - 1;
  bar.replaceChildren(
    <span class="meta" aria-live="polite">{p.from + 1}–{p.to} of {total}</span>,
    <span class="right">
      <button type="button" disabled={atStart} aria-label="First page" onClick={to(0, 0)}>«</button>
      <button type="button" disabled={atStart} onClick={to(p.page - 1, 1)}>Previous</button>
      <span class="meta mono">{p.page + 1} / {p.pages}</span>
      <button type="button" disabled={atEnd} onClick={to(p.page + 1, 2)}>Next</button>
      <button type="button" disabled={atEnd} aria-label="Last page" onClick={to(p.pages - 1, 3)}>»</button>
    </span>,
  );
  return p;
}

/**
 * Ties a <tbody> to the bar under it. Rows are <tr> nodes made with JSX, or HTML strings. `set(rows)` shows new rows from page 1; `set(rows, true)` keeps the
 * current page (for a redraw that does not change which rows match). `after` runs each time rows are drawn.
 */
export function pager(tbody: HTMLElement, bar: HTMLElement, after?: () => void) {
  let rows: (string | Node)[] = [], page = 0;
  function render() {
    const p = drawBar(bar, rows.length, page, (n) => { page = n; render(); });
    page = p.page;
    const shown = rows.slice(p.from, p.to);
    // rows made with JSX are put back as they are; rows given as HTML strings are parsed
    if (shown.every((r) => typeof r === "string")) tbody.innerHTML = shown.join("");
    else tbody.replaceChildren(...shown);
    after?.();
  }
  return {
    set(next: (string | Node)[], keepPage = false) {
      rows = next;
      if (!keepPage) page = 0;
      render();
    },
  };
}
