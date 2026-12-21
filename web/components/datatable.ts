/**
 * A data table with paging, sorting by any column and a filter under each column head. The rows come from
 * `load`, which gets the view (order, page, filters) and answers one page: from the Worker for the store
 * boards, or from rows already in the page with `localRows`. The view is kept in the address, so a sorted,
 * filtered table can be shared and comes back on Back. The rules are in tableview.ts.
 */
import { esc } from "../../lean/html";
import { daysBetween, rangePicker, typedDay } from "./datepick";
import { drawBar, pageSize } from "./pager";
import { firstDir, viewFromUrl, viewToUrl, type Col, type Page, type TableOpts, type View } from "../lib/tableview";

export { localRows, type Col } from "../lib/tableview";

/**
 * Draws the table into `host` and loads its first page. Returns `reload` for a page that changes what
 * `load` reads. `view` changes are written into the address with replaceState.
 */
export function dataTable<R>(host: HTMLElement, o: TableOpts<R>) {
  const params = new URLSearchParams(location.search);
  const view = viewFromUrl(params, o.cols as Col<unknown>[], o.order, o.dir);
  const sortable = (c: Col<R>) => c.sort !== false;
  const filterCell = (c: Col<R>) => {
    const v = view.filter[c.key] ?? "";
    const [lo = "", hi = ""] = v.split("..");
    const label = c.label || c.key;
    if (c.type === "text") return `<input type="search" data-f="${c.key}" value="${esc(v)}" placeholder="Filter" aria-label="Filter ${esc(label)}" autocomplete="off">`;
    if (c.type === "cat") return `<select data-f="${c.key}" aria-label="Filter ${esc(label)}"><option value="">All</option>${v ? `<option selected value="${esc(v)}">${esc(c.choice?.(v) ?? v)}</option>` : ""}</select>`;
    // a day column: the site's range picker, filled in below
    if (c.type === "date") return `<span data-fd="${c.key}"></span>`;
    if (c.type === "num") return `<span class="rng"><input type="search" data-f="${c.key}" data-end="0" value="${esc(lo)}" placeholder="min" aria-label="${esc(label)}, min" inputmode="numeric" autocomplete="off"><input type="search" data-f="${c.key}" data-end="1" value="${esc(hi)}" placeholder="max" aria-label="${esc(label)}, max" inputmode="numeric" autocomplete="off"></span>`;
    return "";
  };
  host.innerHTML = `<div class="card scroll dt"><table><thead><tr>${o.cols.map((c) => `<th class="${[sortable(c) ? "sort" : "", c.num ? "n" : ""].join(" ").trim()}" data-k="${c.key}"${sortable(c) ? ' tabindex="0"' : ""}>${c.label}</th>`).join("")}</tr>
<tr class="dtf">${o.cols.map((c) => `<th${c.num ? ' class="n"' : ""}>${filterCell(c)}</th>`).join("")}</tr></thead><tbody></tbody></table>
<p class="meta dt-none" hidden>${o.empty} <button type="button" class="linkbtn" data-clear>Clear filters</button></p></div><div></div>`;
  const tbody = host.querySelector("tbody")!, bar = host.lastElementChild as HTMLElement, none = host.querySelector<HTMLElement>(".dt-none")!;
  const heads = [...host.querySelectorAll<HTMLElement>("thead tr:first-child th")];
  let seq = 0, facetsDrawn = false;

  // Day filters: one pill per column that opens the calendar, with shortcuts and two boxes to type the days.
  const today = new Date().toISOString().slice(0, 10);
  const pickers = o.cols.filter((c) => c.type === "date").map((c) => {
    const [lo = "", hi = ""] = (view.filter[c.key] ?? "").split("..");
    const [first, last] = c.range ?? ["2009-01-01", today];
    const ui = rangePicker(host.querySelector<HTMLElement>(`[data-fd="${c.key}"]`)!, {
      days: daysBetween(first, last), free: true, fixed: true, typed: true, any: "Any date", label: c.label || c.key,
      from: typedDay(lo, false) ?? "", to: typedDay(hi, true) ?? "", presets: [["Last 7 days", 7], ["Last 30 days", 30], ["Last 90 days", 90]],
      onPick: (f, t) => {
        if (f || t) view.filter[c.key] = `${f}..${t}`; else delete view.filter[c.key];
        view.page = 0;
        save();
        void draw();
      },
    });
    return ui;
  });

  const marks = () => heads.forEach((th) => th.classList.contains("sort") && th.setAttribute("aria-sort", th.dataset.k === view.order ? (view.dir === "asc" ? "ascending" : "descending") : "none"));
  const save = () => {
    const p = viewToUrl(view, new URLSearchParams(location.search), o.order, o.dir);
    const q = p.toString();
    history.replaceState(history.state, "", `${location.pathname}${q ? `?${q}` : ""}${location.hash}`);
  };
  const filtered = () => Object.values(view.filter).some(Boolean);

  async function draw() {
    const mine = ++seq;
    marks();
    tbody.classList.add("busy");
    const size = pageSize();
    let p: Page<R>;
    try {
      p = await o.load({ ...view, filter: { ...view.filter } }, size);
    } catch (e) {
      if (mine !== seq) return;
      tbody.classList.remove("busy");
      throw e;
    }
    if (mine !== seq) return;
    tbody.classList.remove("busy");
    view.page = p.page;
    tbody.innerHTML = p.rows.map((r) => `<tr>${o.cols.map((c) => `<td${c.num ? ' class="n"' : ""}>${c.cell(r)}</td>`).join("")}</tr>`).join("");
    none.hidden = p.matched > 0;
    none.querySelector<HTMLElement>("[data-clear]")!.hidden = !filtered();
    drawBar(bar, p.matched, p.page, (n) => { view.page = n; save(); void draw(); }, (first) => { view.page = Math.floor(first / pageSize()); save(); void draw(); });
    if (p.facets && !facetsDrawn) {
      facetsDrawn = true;
      for (const c of o.cols) {
        const sel = host.querySelector<HTMLSelectElement>(`select[data-f="${c.key}"]`), list = p.facets[c.key];
        if (!sel || !list) continue;
        const cur = view.filter[c.key] ?? "";
        const opts = list.some(([v]) => v === cur) || !cur ? list : [[cur, 0] as [string, number], ...list];
        sel.innerHTML = `<option value="">All</option>${opts.map(([v, n]) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(c.choice?.(v) ?? v)}${n ? ` (${n.toLocaleString("en-US")})` : ""}</option>`).join("")}`;
        // the menu drawn for the select reads its options again
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
    o.loaded?.(p, filtered());
  }

  const resort = (k: string) => {
    const c = o.cols.find((x) => x.key === k)!;
    if (view.order === k) view.dir = view.dir === "asc" ? "desc" : "asc";
    else { view.order = k; view.dir = firstDir(c.type); }
    view.page = 0;
    save();
    void draw();
  };
  heads.forEach((th) => {
    if (!th.classList.contains("sort")) return;
    th.onclick = () => resort(th.dataset.k!);
    th.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); resort(th.dataset.k!); } };
  });

  // Typing waits for a short pause before the rows are asked for again; a menu answers at once.
  let timer = 0;
  const refilter = (key: string, now: boolean) => {
    const els = [...host.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-f="${key}"]`)];
    const c = o.cols.find((x) => x.key === key)!;
    let v: string;
    if (els.length === 2) {
      const [a, b] = els.map((e) => e.value.trim());
      const ok = (x: string) => x === "" || Number.isFinite(Number(x.replace(/,/g, "")));
      els.forEach((e) => e.toggleAttribute("aria-invalid", !ok(e.value.trim())));
      const clean = (x: string) => (ok(x) ? x.replace(/,/g, "") : "");
      v = clean(a) || clean(b) ? `${clean(a)}..${clean(b)}` : "";
    } else v = els[0].value.trim();
    if ((view.filter[key] ?? "") === v) return;
    if (v) view.filter[key] = v; else delete view.filter[key];
    view.page = 0;
    clearTimeout(timer);
    const go = () => { save(); void draw(); };
    if (now) go(); else timer = window.setTimeout(go, 300);
  };
  host.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-f]").forEach((el) => {
    if (el instanceof HTMLSelectElement) el.addEventListener("change", () => refilter(el.dataset.f!, true));
    else el.addEventListener("input", () => refilter(el.dataset.f!, false));
  });
  none.querySelector<HTMLElement>("[data-clear]")!.onclick = () => {
    view.filter = {};
    view.page = 0;
    host.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-f]").forEach((el) => { el.value = ""; el.removeAttribute("aria-invalid"); });
    pickers.forEach((p) => p.set("", ""));
    save();
    void draw();
  };

  return { ready: draw(), reload: () => { view.page = 0; return draw(); } };
}
