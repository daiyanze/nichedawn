import { Html, listen, signal, type Child } from "../../lean";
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

const Ic = ({ name }: { name: Parameters<typeof ic>[0] }) => <Html html={ic(name)} />;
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

type Mark = "" | "on" | "in";
interface Parts {
  /** the column beside the calendar (shortcuts, typed days) */
  side: () => Child;
  /** how a day is marked; may read signals, and the day's cell follows them */
  mark: (d: string) => Mark;
  pick: (d: string) => void;
  /** the day the calendar opens on */
  start: () => string;
  hover?: (d: string | null) => void;
}

/** Shared calendar popover, opened by `btn` and put at the end of `host`. */
function popover(host: HTMLElement, btn: HTMLButtonElement, o: Base & { one?: boolean }, parts: Parts) {
  const set = new Set(o.days), first = o.days[0], last = o.days[o.days.length - 1];
  const [y0, m0] = ym(parts.start() || last);
  /** the month (or, with `months`, the year) on show */
  const at = signal({ y: y0, m: m0, months: false });
  /** the one day cell that takes Tab (the others are reached with the arrow keys) */
  const focusDay = signal("");
  const shown = signal(false);

  const monthHasScan = (yy: number, mm: number) => o.days.some((d) => d.startsWith(`${yy}-${pad(mm + 1)}`));
  const go = (next: { y: number; m: number; months: boolean }) => { at.value = next; place(); };
  const nav = (k: number) => {
    let { y, m } = at.value;
    const { months } = at.value;
    if (months) y += k;
    else { m += k; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } }
    go({ y, m, months });
    pop.querySelector<HTMLElement>(`[data-nav="${k}"]`)?.focus();
  };
  const focusCell = () => (pop.querySelector<HTMLElement>(`[data-d="${focusDay.value}"]`) ?? pop.querySelector<HTMLElement>(".dp-title"))?.focus();

  const Months = ({ y }: { y: number }) => (
    <div class="dp-months">
      {Array.from({ length: 12 }, (_, i) => {
        const ok = monthHasScan(y, i), on = parts.start().startsWith(`${y}-${pad(i + 1)}`);
        return (
          <button type="button" aria-disabled={ok ? undefined : "true"} tabindex={ok ? undefined : "-1"} class={on ? "on" : ""}
            onClick={() => { if (!ok) return; go({ y, m: i, months: false }); focusCell(); }}>
            {monthName(y, i, "short")}
          </button>
        );
      })}
    </div>
  );

  function Days({ y, m }: { y: number; m: number }) {
    const lead = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate(), month = `${y}-${pad(m + 1)}`;
    const fd = focusDay.peek();
    if (!fd.startsWith(month) || !set.has(fd)) focusDay.value = o.days.find((d) => d.startsWith(month)) ?? "";
    return (
      <div class="dp-grid" role="group">
        {DOW.map((w) => <span class="dow">{w}</span>)}
        {Array.from({ length: lead }, () => <span></span>)}
        {Array.from({ length: n }, (_, i) => {
          const k = iso(y, m, i + 1), x = o.info?.[k], ok = set.has(k), sh = shade(x);
          const mark = () => (ok ? parts.mark(k) : "");
          return (
            <button type="button" data-d={k} class={mark} aria-label={k} aria-disabled={ok ? undefined : "true"}
              title={o.free ? undefined : ok ? tip(x) : "No scan"} tabindex={() => (k === focusDay.value ? 0 : -1)}
              aria-pressed={() => (mark() === "on" ? "true" : undefined)} onClick={() => ok && parts.pick(k)}>
              {i + 1}{sh ? <i style={`--c:var(--sh${sh})`}></i> : null}
            </button>
          );
        })}
      </div>
    );
  }

  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); open(false); return btn.focus(); }
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-d]");
    if (!cell) return;
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    const page = ({ PageUp: -1, PageDown: 1 } as Record<string, number>)[e.key];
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
      const t = new Date(cy, cm + page, 1), tm = `${t.getFullYear()}-${pad(t.getMonth() + 1)}`;
      const inMonth = o.days.filter((d) => d.startsWith(tm));
      next = inMonth.find((d) => Number(d.slice(8)) >= cd) ?? inMonth[inMonth.length - 1];
    }
    if (!next) return;
    focusDay.value = next;
    const [ny, nm] = ym(next);
    if (ny !== cy || nm !== cm) go({ y: ny, m: nm, months: false });
    focusCell();
  };
  const over = (e: PointerEvent) => { const d = (e.target as HTMLElement).closest<HTMLElement>("[data-d]")?.dataset.d; parts.hover?.(d !== undefined && set.has(d) ? d : null); };

  const pop = (
    <div class={{ "dp-pop": true, end: o.align === "end", one: !!o.one }} role="dialog" aria-label={o.label} hidden={() => !shown.value}
      onKeyDown={keys} onPointerOver={parts.hover && over} onPointerLeave={parts.hover && (() => parts.hover!(null))}>
      {parts.side}
      <div class="dp-cal">
        {() => {
          const { y, m, months } = at.value;
          const canBack = months ? Number(first.slice(0, 4)) < y : iso(y, m, 1) > first;
          const t = new Date(y, m + 1, 1), canFwd = months ? Number(last.slice(0, 4)) > y : iso(t.getFullYear(), t.getMonth(), 1) <= last;
          return (
            <>
              <div class="dp-head">
                <button type="button" class="dp-title" aria-label={months ? "Show days" : "Show months"}
                  onClick={() => { go({ y, m, months: !months }); pop.querySelector<HTMLElement>(".dp-title")?.focus(); }}>
                  {months ? y : monthName(y, m)}<Ic name="down" />
                </button>
                <span>
                  <button type="button" class="dp-nav" data-nav="-1" aria-label={months ? "Previous year" : "Previous month"} disabled={!canBack} onClick={() => nav(-1)}><Ic name="left" /></button>
                  <button type="button" class="dp-nav" data-nav="1" aria-label={months ? "Next year" : "Next month"} disabled={!canFwd} onClick={() => nav(1)}><Ic name="right" /></button>
                </span>
              </div>
              {months ? <Months y={y} /> : <Days y={y} m={m} />}
            </>
          );
        }}
      </div>
    </div>
  ) as HTMLElement;
  host.append(pop);

  function open(on: boolean) {
    shown.value = on;
    btn.setAttribute("aria-expanded", String(on));
    if (on) { const [y, m] = ym(parts.start()); focusDay.value = parts.start(); go({ y, m, months: false }); focusCell(); }
  }
  // In a table head the popover would be cut off by the scrolling box around the table: it sits on the page instead.
  function place() {
    if (!o.fixed || pop.hidden) return;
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
  onDoc("pointerdown", (e) => { if (!pop.hidden && !host.contains(e.target as Node)) open(false); });
  btn.addEventListener("click", () => open(pop.hidden !== false));
  return { open, first, last };
}

/** The pill that shows the choice and opens the calendar. */
const Pill = ({ label, text, none, onKeyDown }: { label: string; text: () => string; none?: () => boolean; onKeyDown?: (e: KeyboardEvent) => void }) => (
  <button type="button" class={() => ({ "dp-btn": true, "dp-none": !!none?.() })} aria-haspopup="dialog" aria-expanded="false" aria-label={label} onKeyDown={onKeyDown}>
    <span class="mono">{text}</span><Ic name="down" />
  </button>
) as HTMLButtonElement;

/** Pick one scan. */
export function dayPicker(host: HTMLElement, o: DayOpts) {
  const value = signal(o.value), last = o.days[o.days.length - 1];
  const i = () => o.days.indexOf(value.value);
  const choose = (d: string) => { if (d === value.peek()) return; value.value = d; o.onPick(d); };
  const step = (k: number) => { const d = o.days[i() + k]; if (d) choose(d); };
  const btn = Pill({ label: o.label, text: () => value.value, onKeyDown: (e) => { const k = ({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key]; if (k && o.steps) { e.preventDefault(); step(k); } } });
  const Step = ({ k }: { k: number }) => (
    <button type="button" class="dp-step" aria-label={k < 0 ? "Previous scan" : "Next scan"} disabled={() => i() + k < 0 || i() + k >= o.days.length} onClick={() => step(k)}>
      <Ic name={k < 0 ? "left" : "right"} />
    </button>
  );
  host.classList.add("dp");
  host.replaceChildren(...(o.steps ? [<Step k={-1} />, btn, <Step k={1} />] : [btn]));
  const p = popover(host, btn, { ...o, one: true }, {
    // One shortcut does not need a column of its own: it sits under the month ("one").
    side: () => (
      <div class="dp-side">
        <button type="button" class="dp-item" onClick={() => { p.open(false); choose(last); }}>Latest scan{value.value === last ? <Ic name="check" /> : null}</button>
      </div>
    ),
    mark: (d) => (d === value.value ? "on" : ""),
    pick: (d) => { p.open(false); btn.focus(); choose(d); },
    start: () => value.peek(),
  });
}

const PRESETS: [string, number][] = [["Last 7 scans", 7], ["Last 30 scans", 30], ["Last 90 scans", 90], ["All scans", 0]];

/** Pick a span of scans (or of days, with `free`): a shortcut, a first and a last day on the calendar, or typed. */
export function rangePicker(host: HTMLElement, o: RangeOpts) {
  const from = signal(o.from), to = signal(o.to), anchor = signal<string | null>(null), over = signal<string | null>(null);
  const presets = o.presets ?? PRESETS;
  const last = o.days[o.days.length - 1];
  const presetFrom = (n: number) => (n ? o.days[Math.max(0, o.days.length - n)] : o.days[0]);
  const span = (): [string, string] => { const a = anchor.value, v = over.value; return a ? (v ? (v < a ? [v, a] : [a, v]) : [a, a]) : [from.value, to.value]; };
  const mark = (d: string): Mark => { const [a, b] = span(); if (!a && !b) return ""; const lo = a || "0", hi = b || "9"; return d === a || d === b ? "on" : d > lo && d < hi ? "in" : ""; };
  const done = (f: string, t: string) => { from.value = f; to.value = t; anchor.value = null; p.open(false); btn.focus(); o.onPick(f, t); };
  const btn = Pill({
    label: o.label,
    text: () => (!from.value && !to.value ? o.any ?? "" : from.value === to.value ? from.value : `${from.value || "…"} – ${to.value || "…"}`),
    none: () => !from.value && !to.value,
  });
  // Opening always starts a fresh pick; this runs before the popover's own click handler opens it.
  btn.addEventListener("click", () => { anchor.value = over.value = null; });
  host.classList.add("dp");
  host.replaceChildren(btn);

  /** The two boxes to type the first and last day: Enter in either takes both. A box left empty leaves that end open. */
  function Typed() {
    const box = (end: "from" | "to") => <input type="text" value={(end === "from" ? from : to).value} placeholder={end} aria-label={`${o.label}, ${end}`} inputmode="numeric" maxlength="10" autocomplete="off" onKeyDown={take} /> as HTMLInputElement;
    const a = box("from"), b = box("to");
    function take(e: KeyboardEvent) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const f = a.value.trim() ? typedDay(a.value, false) : "", t = b.value.trim() ? typedDay(b.value, true) : "";
      a.toggleAttribute("aria-invalid", f === null);
      b.toggleAttribute("aria-invalid", t === null);
      if (f === null || t === null || (!o.any && (!f || !t))) return;
      done(...((f && t && f > t ? [t, f] : [f, t]) as [string, string]));
    }
    return <div class="dp-type">{a}{b}</div>;
  }

  const p = popover(host, btn, o, {
    side: () => (
      <div class="dp-side">
        {o.typed ? <Typed /> : null}
        {presets.map(([t, n]) => (
          <button type="button" class="dp-item" onClick={() => done(presetFrom(n), last)}>
            {t}{() => (!anchor.value && to.value === last && from.value === presetFrom(n) ? <Ic name="check" /> : null)}
          </button>
        ))}
        {o.any ? <button type="button" class="dp-item" onClick={() => done("", "")}>{o.any}{() => (!from.value && !to.value && !anchor.value ? <Ic name="check" /> : null)}</button> : null}
      </div>
    ),
    mark,
    pick: (d) => {
      const a = anchor.peek();
      if (!a) { anchor.value = d; over.value = null; return void host.querySelector<HTMLElement>(`[data-d="${d}"]`)?.focus(); }
      done(...((d < a ? [d, a] : [a, d]) as [string, string]));
    },
    start: () => to.peek() || from.peek() || last,
    hover: (d) => { if (anchor.peek()) over.value = d; },
  });
  return { set(f: string, t: string) { from.value = f; to.value = t; } };
}
