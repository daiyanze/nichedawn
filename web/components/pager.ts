/**
 * Paging for the data tables: a table shows one page of rows, with a bar under it to move between pages
 * and choose how many rows a page holds. The choice is remembered and shared by every table.
 */
import { kept } from "../../lean";
import { pageOf, PAGE_SIZES } from "../lib/model";

const saved = Number(kept.get("pageSize"));
let size: number = (PAGE_SIZES as readonly number[]).includes(saved) ? saved : PAGE_SIZES[0];

/** How many rows a page holds, as last chosen on any table. */
export const pageSize = () => size;

/**
 * Draws the bar for `total` rows at page `page` (from 0). `go` gets the page asked for, `resize` the first
 * row of the current page after a new size was chosen (so the rows in view stay in view).
 */
export function drawBar(bar: HTMLElement, total: number, page: number, go: (page: number) => void, resize: (first: number) => void) {
  const p = pageOf(total, page, size);
  bar.className = "pager";
  // Nothing to page through: no bar.
  bar.hidden = total <= PAGE_SIZES[0];
  bar.innerHTML = bar.hidden ? "" : `<span class="meta" aria-live="polite">${p.from + 1}–${p.to} of ${total}</span>
<span class="right"><label class="meta">Rows <select data-size aria-label="Rows per page">${PAGE_SIZES.map((s) => `<option${s === size ? " selected" : ""}>${s}</option>`).join("")}</select></label>
<button type="button" data-go="0"${p.page ? "" : " disabled"} aria-label="First page">«</button>
<button type="button" data-go="${p.page - 1}"${p.page ? "" : " disabled"}>Previous</button>
<span class="meta mono">${p.page + 1} / ${p.pages}</span>
<button type="button" data-go="${p.page + 1}"${p.page < p.pages - 1 ? "" : " disabled"}>Next</button>
<button type="button" data-go="${p.pages - 1}"${p.page < p.pages - 1 ? "" : " disabled"} aria-label="Last page">»</button></span>`;
  bar.querySelectorAll<HTMLButtonElement>("[data-go]").forEach((b, i) => (b.onclick = () => {
    go(Number(b.dataset.go));
    // The bar was redrawn: put the keyboard back on the same button, or on one that still works.
    const again = [...bar.querySelectorAll<HTMLButtonElement>("[data-go]")];
    (again[i]?.disabled ? again.find((x) => !x.disabled) : again[i])?.focus();
  }));
  const sel = bar.querySelector<HTMLSelectElement>("[data-size]");
  if (sel) sel.onchange = () => {
    const first = p.page * size;
    size = Number(sel.value);
    kept.set("pageSize", String(size));
    resize(first);
    bar.querySelector<HTMLSelectElement>("[data-size]")?.focus();
  };
  return p;
}

/**
 * Ties a <tbody> to the bar under it. Rows are <tr> nodes made with JSX, or HTML strings. `set(rows)` shows new rows from page 1; `set(rows, true)` keeps the
 * current page (for a redraw that does not change which rows match). `after` runs each time rows are drawn.
 */
export function pager(tbody: HTMLElement, bar: HTMLElement, after?: () => void) {
  let rows: (string | Node)[] = [], page = 0;
  function render() {
    const p = drawBar(bar, rows.length, page, (n) => { page = n; render(); }, (first) => { page = Math.floor(first / size); render(); });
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
