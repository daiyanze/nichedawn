import { listen } from "../../lean";
import { ic } from "./icons";
import type { DayMeta } from "../../src/types";
import { lang } from "../shell/i18n";
import { typedDay } from "../lib/days";

export { daysBetween, typedDay } from "../lib/days";

/**
 * The one date picker of the site. A pill shows the chosen scan; it opens a small month calendar in which
 * only days with a scan can be picked, each with the same shade dot as the scan squares in the rail.
 * The title of the calendar switches to a year of months, so going back a long way stays a few clicks.
 *
 * dayPicker: one scan, with ‹ › beside the pill to step to the scan before or after (also ← → on the pill).
 * rangePicker: a span of scans, with presets on the left; click a first and a last day.
 *
 * In the calendar: arrow keys move a day or a week, Page Up / Page Down a month, Enter picks, Escape closes.
 */

type Info = Record<string, DayMeta>;
interface Base {
  days: string[]; info?: Info; label: string; align?: "start" | "end";
  /** every day can be picked, not only scan days: no scan dots or tips */
  free?: boolean;
  /** placed on the page with position: fixed, for a picker inside a box that scrolls or clips (a table head) */
  fixed?: boolean;
}
export interface DayOpts extends Base { value: string; steps?: boolean; onPick: (day: string) => void }
export interface RangeOpts extends Base {
  from: string; to: string; onPick: (from: string, to: string) => void;
  /** the shortcuts on the left; the default counts scans */
  presets?: [string, number][];
  /** allows no range at all ("" .. ""): the pill then shows this, and a last shortcut with it clears the range */
  any?: string;
  /** two boxes above the shortcuts to type the first and last day (2026, 2026-12 or 2026-12-05) */
  typed?: boolean;
}

const DOWN = ic("down"), LEFT = ic("left"), RIGHT = ic("right"), CHECK = ic("check");
const LOCALE = lang === "zh" ? "zh-CN" : "en-US";
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const ym = (s: string) => [Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1] as const;
const monthName = (y: number, m: number, form: "long" | "short" = "long") =>
  new Date(y, m, 1).toLocaleDateString(LOCALE, form === "long" ? { month: "long", year: "numeric" } : { month: "short" });
// Monday first; 2024-01-01 was a Monday.
const DOW = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(LOCALE, { weekday: "narrow" }));
const shade = (x?: DayMeta) => { if (!x) return 0; const n = (x.go || 0) + (x.watch || 0); return x.go ? 3 : n > 1 ? 2 : n ? 1 : 0; };
const tip = (x?: DayMeta) => (x ? `${(x.new ?? 0).toLocaleString("en-US")} new extensions, ${x.go || 0} to build, ${x.watch || 0} to watch` : "No scan");

/** Shared calendar popover. `sel` says how each day is marked; `pick` gets the clicked day. */
function popover(host: HTMLElement, o: Base, side: () => string, sel: (d: string) => "" | "on" | "in", pick: (d: string) => void, start: () => string, hover?: (d: string | null) => void) {
  const set = new Set(o.days), first = o.days[0], last = o.days[o.days.length - 1];
  const pop = document.createElement("div");
  pop.className = "dp-pop" + (o.align === "end" ? " end" : "");
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", o.label);
  pop.hidden = true;
  host.append(pop);
  const btn = host.querySelector<HTMLButtonElement>(".dp-btn")!;
  let y = 0, m = 0, months = false, focusDay = "";

  const monthHasScan = (yy: number, mm: number) => o.days.some((d) => d.startsWith(`${yy}-${pad(mm + 1)}`));
  const canBack = () => (months ? Number(first.slice(0, 4)) < y : iso(y, m, 1) > first);
  const canFwd = () => { const t = new Date(y, m + 1, 1); return months ? Number(last.slice(0, 4)) > y : iso(t.getFullYear(), t.getMonth(), 1) <= last; };

  function draw() {
    let body: string;
    if (months) {
      body = `<div class="dp-months">${Array.from({ length: 12 }, (_, i) => {
        const ok = monthHasScan(y, i), on = start().startsWith(`${y}-${pad(i + 1)}`);
        return `<button type="button" data-m="${i}"${ok ? "" : ` aria-disabled="true" tabindex="-1"`} class="${on ? "on" : ""}">${monthName(y, i, "short")}</button>`;
      }).join("")}</div>`;
    } else {
      const lead = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
      if (!focusDay.startsWith(`${y}-${pad(m + 1)}`) || !set.has(focusDay)) focusDay = o.days.find((d) => d.startsWith(`${y}-${pad(m + 1)}`)) ?? "";
      let cells = "<span></span>".repeat(lead);
      for (let d = 1; d <= n; d++) {
        const k = iso(y, m, d), x = o.info?.[k], ok = set.has(k), s = ok ? sel(k) : "", sh = shade(x);
        const t = o.free ? (ok ? "" : ` aria-disabled="true"`) : ok ? ` title="${tip(x)}"` : ` aria-disabled="true" title="No scan"`;
        cells += `<button type="button" data-d="${k}" class="${s}" aria-label="${k}"${t} tabindex="${k === focusDay ? 0 : -1}"${s === "on" ? ` aria-pressed="true"` : ""}>${d}${sh ? `<i style="--c:var(--sh${sh})"></i>` : ""}</button>`;
      }
      body = `<div class="dp-grid" role="group">${DOW.map((w) => `<span class="dow">${w}</span>`).join("")}${cells}</div>`;
    }
    pop.innerHTML = `${side()}<div class="dp-cal"><div class="dp-head">
<button type="button" class="dp-title" aria-label="${months ? "Show days" : "Show months"}">${months ? y : monthName(y, m)}${DOWN}</button>
<span><button type="button" class="dp-nav" data-nav="-1" aria-label="${months ? "Previous year" : "Previous month"}"${canBack() ? "" : " disabled"}>${LEFT}</button><button type="button" class="dp-nav" data-nav="1" aria-label="${months ? "Next year" : "Next month"}"${canFwd() ? "" : " disabled"}>${RIGHT}</button></span></div>${body}</div>`;
  }
  const move = (k: number) => {
    if (months) y += k;
    else { m += k; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } }
  };
  const focusCell = () => (pop.querySelector<HTMLElement>(`[data-d="${focusDay}"]`) ?? pop.querySelector<HTMLElement>(".dp-title"))?.focus();

  const open = (on: boolean) => {
    pop.hidden = !on;
    btn.setAttribute("aria-expanded", String(on));
    if (on) { [y, m] = ym(start()); focusDay = start(); months = false; draw(); place(); focusCell(); }
  };
  // In a table head the popover would be cut off by the scrolling box around the table: it sits on the page instead.
  function place() {
    if (!o.fixed) return;
    const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.position = "fixed";
    pop.style.left = `${Math.max(16, Math.min(r.left, innerWidth - w - 16))}px`;
    pop.style.top = `${r.bottom + 6 + h > innerHeight - 8 && r.top - 6 - h > 8 ? r.top - 6 - h : r.bottom + 6}px`;
  }
  // On document, so taken off when the page is left (listen), or at the first event after the picker is gone (a table
  // head drawn again after the page was): else every visit to a page with a picker leaves two more behind.
  const offs: (() => void)[] = [];
  const onDoc = <K extends keyof DocumentEventMap>(type: K, fn: (e: DocumentEventMap[K]) => void, capture = false) =>
    offs.push(listen(document, type, (e) => { if (!host.isConnected) offs.forEach((off) => off()); else fn(e); }, capture));
  if (o.fixed) onDoc("scroll", (e) => { if (!pop.hidden && !pop.contains(e.target as Node)) open(false); }, true);
  btn.addEventListener("click", () => open(pop.hidden !== false));
  pop.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!t || t.getAttribute("aria-disabled") === "true") return;
    if (t.classList.contains("dp-title")) { months = !months; draw(); place(); return void pop.querySelector<HTMLElement>(".dp-title")?.focus(); }
    if (t.dataset.nav) { move(Number(t.dataset.nav)); draw(); place(); return void pop.querySelector<HTMLElement>(`[data-nav="${t.dataset.nav}"]`)?.focus(); }
    if (t.dataset.m) { m = Number(t.dataset.m); months = false; draw(); place(); return focusCell(); }
    if (t.dataset.d) return pick(t.dataset.d);
  });
  if (hover) {
    pop.addEventListener("pointerover", (e) => { const d = (e.target as HTMLElement).closest<HTMLElement>("[data-d]")?.dataset.d; hover(d !== undefined && set.has(d) ? d : null); });
    pop.addEventListener("pointerleave", () => hover(null));
  }
  pop.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); open(false); return btn.focus(); }
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-d]");
    if (!cell) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const page = { PageUp: -1, PageDown: 1 }[e.key];
    if (!step && !page) return;
    e.preventDefault();
    const [cy, cm] = ym(cell.dataset.d!), cd = Number(cell.dataset.d!.slice(8));
    // Walk to the next day with a scan in that direction; a month step lands on the same date or the nearest scan.
    let next: string | undefined;
    if (step) {
      const t = new Date(cy, cm, cd + step);
      const want = iso(t.getFullYear(), t.getMonth(), t.getDate());
      next = step > 0 ? o.days.find((d) => d >= want) : [...o.days].reverse().find((d) => d <= want);
    } else {
      const t = new Date(cy, cm + page!, 1), tm = `${t.getFullYear()}-${pad(t.getMonth() + 1)}`;
      const inMonth = o.days.filter((d) => d.startsWith(tm));
      next = inMonth.find((d) => Number(d.slice(8)) >= cd) ?? inMonth[inMonth.length - 1];
    }
    if (!next) return;
    focusDay = next;
    [y, m] = ym(next);
    draw();
    place();
    focusCell();
  });
  onDoc("pointerdown", (e) => { if (!pop.hidden && !host.contains(e.target as Node)) open(false); });
  return { open, draw, first, last };
}

const pill = (label: string, text: string) =>
  `<button type="button" class="dp-btn" aria-haspopup="dialog" aria-expanded="false" aria-label="${label}"><span class="mono">${text}</span>${DOWN}</button>`;

/** Pick one scan. */
export function dayPicker(host: HTMLElement, o: DayOpts) {
  let value = o.value;
  const i = () => o.days.indexOf(value);
  host.classList.add("dp");
  host.innerHTML = o.steps
    ? `<button type="button" class="dp-step" data-step="-1" aria-label="Previous scan">${LEFT}</button>${pill(o.label, value)}<button type="button" class="dp-step" data-step="1" aria-label="Next scan">${RIGHT}</button>`
    : pill(o.label, value);
  const choose = (d: string) => { if (d === value) return; value = d; sync(); o.onPick(d); };
  const p = popover(host, o,
    () => `<div class="dp-side"><button type="button" class="dp-item" data-last>Latest scan${value === o.days[o.days.length - 1] ? CHECK : ""}</button></div>`,
    (d) => (d === value ? "on" : ""),
    (d) => { p.open(false); host.querySelector<HTMLElement>(".dp-btn")!.focus(); choose(d); },
    () => value);
  // One shortcut does not need a column of its own: it sits under the month.
  host.querySelector(".dp-pop")!.classList.add("one");
  host.querySelector(".dp-pop")!.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("[data-last]")) { p.open(false); choose(p.last); }
  });
  function sync() {
    host.querySelector(".dp-btn .mono")!.textContent = value;
    host.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) => { const j = i() + Number(b.dataset.step); b.disabled = j < 0 || j >= o.days.length; });
  }
  const step = (k: number) => { const d = o.days[i() + k]; if (d) choose(d); };
  host.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) => (b.onclick = () => step(Number(b.dataset.step))));
  host.querySelector(".dp-btn")!.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: -1, ArrowRight: 1 }[(e as KeyboardEvent).key];
    if (k && o.steps) { e.preventDefault(); step(k); }
  });
  sync();
}

const PRESETS: [string, number][] = [["Last 7 scans", 7], ["Last 30 scans", 30], ["Last 90 scans", 90], ["All scans", 0]];

/** Pick a span of scans (or of days, with `free`): a shortcut, a first and a last day on the calendar, or typed. */
export function rangePicker(host: HTMLElement, o: RangeOpts) {
  let from = o.from, to = o.to, anchor: string | null = null, over: string | null = null;
  const presets = o.presets ?? PRESETS;
  host.classList.add("dp");
  host.innerHTML = pill(o.label, "");
  // Opening always starts a fresh pick; this runs before the popover's own click handler draws.
  host.querySelector(".dp-btn")!.addEventListener("click", () => { anchor = over = null; });
  const presetFrom = (n: number) => (n ? o.days[Math.max(0, o.days.length - n)] : o.days[0]);
  const span = (): [string, string] => (anchor ? (over ? (over < anchor ? [over, anchor] : [anchor, over]) : [anchor, anchor]) : [from, to]);
  const mark = (d: string): "" | "on" | "in" => { const [a, b] = span(); if (!a && !b) return ""; const lo = a || "0", hi = b || "9"; return d === a || d === b ? "on" : d > lo && d < hi ? "in" : ""; };
  const typed = () => (o.typed ? `<div class="dp-type"><input type="text" data-t="0" value="${from}" placeholder="from" aria-label="${o.label}, from" inputmode="numeric" maxlength="10" autocomplete="off"><input type="text" data-t="1" value="${to}" placeholder="to" aria-label="${o.label}, to" inputmode="numeric" maxlength="10" autocomplete="off"></div>` : "");
  const p = popover(host, o,
    () => `<div class="dp-side">${typed()}${presets.map(([t, n]) => {
      const on = !anchor && to === p.last && from === presetFrom(n);
      return `<button type="button" class="dp-item" data-n="${n}">${t}${on ? CHECK : ""}</button>`;
    }).join("")}${o.any ? `<button type="button" class="dp-item" data-any>${o.any}${!from && !to && !anchor ? CHECK : ""}</button>` : ""}</div>`,
    mark,
    (d) => {
      if (!anchor) { anchor = d; over = null; p.draw(); return void host.querySelector<HTMLElement>(`[data-d="${d}"]`)?.focus(); }
      [from, to] = d < anchor ? [d, anchor] : [anchor, d];
      anchor = over = null;
      done();
    },
    () => to || from || p.last,
    (d) => {
      if (!anchor) return;
      over = d;
      host.querySelectorAll<HTMLElement>(".dp-grid [data-d]").forEach((c) => { c.className = mark(c.dataset.d!); });
    });
  const pop = host.querySelector<HTMLElement>(".dp-pop")!;
  pop.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-n]");
    if (b) { from = presetFrom(Number(b.dataset.n)); to = p.last; anchor = null; done(); }
    if ((e.target as HTMLElement).closest("[data-any]")) { from = to = ""; anchor = null; done(); }
  });
  // Typed days: Enter in either box takes both. A box left empty leaves that end open.
  pop.addEventListener("keydown", (e) => {
    const box = (e.target as HTMLElement).closest<HTMLInputElement>("[data-t]");
    if (!box || e.key !== "Enter") return;
    e.preventDefault();
    const [a, b] = [...pop.querySelectorAll<HTMLInputElement>("[data-t]")];
    const f = a.value.trim() ? typedDay(a.value, false) : "", t = b.value.trim() ? typedDay(b.value, true) : "";
    a.toggleAttribute("aria-invalid", f === null);
    b.toggleAttribute("aria-invalid", t === null);
    if (f === null || t === null || (!o.any && (!f || !t))) return;
    [from, to] = f && t && f > t ? [t, f] : [f, t];
    anchor = null;
    done();
  });
  function done() { p.open(false); sync(); host.querySelector<HTMLElement>(".dp-btn")!.focus(); o.onPick(from, to); }
  function sync() {
    const el = host.querySelector(".dp-btn .mono")!;
    el.textContent = !from && !to ? o.any ?? "" : from === to ? from : `${from || "…"} – ${to || "…"}`;
    host.querySelector(".dp-btn")!.classList.toggle("dp-none", !from && !to);
  }
  sync();
  return { set(f: string, t: string) { from = f; to = t; sync(); } };
}
