import { Html, listen, signal, type Child } from "../../lean";
import { ic } from "./icons";
import type { DayMeta } from "../../src/types";
import { lang } from "../shell/i18n";
import { typedDay } from "../lib/days";

export { daysBetween, typedDay } from "../lib/days";

/**
 * The one date picker of the site. A pill shows the choice; it opens shortcuts on the left and a calendar on the
 * right: two months side by side on a page, one in a table head (fixed). Only days with a scan can be picked; a
 * green dot marks a day with a term to build now, a yellow one a day with terms to watch. The title of the first
 * month switches to a year of months, so going back a long way stays a few clicks.
 *
 * dayPicker: one scan, with ‹ › beside the pill to step to the scan before or after (also ← → on the pill).
 * rangePicker: a span of scans. Shortcuts or a first and a last click (or the two boxes at the bottom) make a
 * choice that is only taken with Apply (or Enter in a box); Cancel or Escape leaves the old one.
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
/** The dot under a day: a term to build now (green) or to watch (yellow) that day. */
const dot = (x?: DayMeta) => (!x ? "" : x.go ? "g" : x.watch ? "w" : "");
const tip = (x?: DayMeta) => (x ? `${(x.new ?? 0).toLocaleString("en-US")} new extensions, ${x.go || 0} to build, ${x.watch || 0} to watch` : "No scan");

type Mark = "" | "on" | "in" | "on s" | "on e";
interface Parts {
  /** the column beside the calendar (shortcuts) */
  side: () => Child;
  /** the bar under the calendar (the range being made, Cancel and Apply) */
  foot?: () => Child;
  /** how a day is marked; may read signals, and the day's cell follows them */
  mark: (d: string) => Mark;
  pick: (d: string) => void;
  /** the day the calendar opens on (shown in the last month) */
  start: () => string;
  hover?: (d: string | null) => void;
  /** Escape or a click outside */
  dismiss?: () => void;
}

/** Shared calendar popover, opened by `btn` and put at the end of `host`. */
function popover(host: HTMLElement, btn: HTMLButtonElement, o: Base, parts: Parts) {
  const set = new Set(o.days), first = o.days[0], last = o.days[o.days.length - 1];
  /** how many months side by side: two on a page, one in a table head or on a small screen */
  const count = o.fixed || matchMedia("(max-width: 640px)").matches ? 1 : 2;
  /** the first month on show (from the end it is opened on), or with `months` a year of months */
  const firstShown = (d: string) => { const [y, m] = ym(d || last); return count === 2 ? (m ? { y, m: m - 1 } : { y: y - 1, m: 11 }) : { y, m }; };
  const at = signal({ ...firstShown(parts.start()), months: false });
  /** the one day cell that takes Tab (the others are reached with the arrow keys) */
  const focusDay = signal("");
  const shown = signal(false);

  const plus = (y: number, m: number, k: number) => { const t = new Date(y, m + k, 1); return { y: t.getFullYear(), m: t.getMonth() }; };
  const monthHasScan = (yy: number, mm: number) => o.days.some((d) => d.startsWith(`${yy}-${pad(mm + 1)}`));
  const go = (next: { y: number; m: number; months: boolean }) => { at.value = next; place(); };
  const nav = (k: number) => {
    const { y, m, months } = at.value;
    go(months ? { y: y + k, m, months } : { ...plus(y, m, k), months });
    pop.querySelector<HTMLElement>(`[data-nav="${k}"]`)?.focus();
  };
  const focusCell = () => (pop.querySelector<HTMLElement>(`[data-d="${focusDay.value}"]`) ?? pop.querySelector<HTMLElement>(".dp-title"))?.focus();
  /** the day the keyboard lands on in a month: the focused one if it is there, else the month's first scan */
  const landing = (y: number, m: number) => {
    const month = `${y}-${pad(m + 1)}`, fd = focusDay.peek();
    return fd.startsWith(month) && set.has(fd) ? fd : o.days.find((d) => d.startsWith(month)) ?? "";
  };

  const Months = ({ y }: { y: number }) => (
    <div class="dp-months">
      {Array.from({ length: 12 }, (_, i) => {
        const ok = monthHasScan(y, i), on = parts.start().startsWith(`${y}-${pad(i + 1)}`);
        return (
          <button type="button" aria-disabled={ok ? undefined : "true"} tabindex={ok ? undefined : "-1"} class={on ? "on" : ""}
            onClick={() => { if (!ok) return; focusDay.value = landing(y, i); go({ ...(count === 2 ? plus(y, i, -1) : { y, m: i }), months: false }); focusCell(); }}>
            {monthName(y, i, "short")}
          </button>
        );
      })}
    </div>
  );

  function Days({ y, m }: { y: number; m: number }) {
    const lead = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
    return (
      <div class="dp-grid" role="group" aria-label={monthName(y, m)}>
        {DOW.map((w) => <span class="dow">{w}</span>)}
        {Array.from({ length: lead }, () => <span></span>)}
        {Array.from({ length: n }, (_, i) => {
          const k = iso(y, m, i + 1), x = o.info?.[k], ok = set.has(k), dt = o.free ? "" : dot(x);
          const mark = () => (ok ? parts.mark(k) : "");
          return (
            <button type="button" data-d={k} class={mark} aria-label={k} aria-disabled={ok ? undefined : "true"}
              title={o.free ? undefined : ok ? tip(x) : "No scan"} tabindex={() => (k === focusDay.value ? 0 : -1)}
              aria-pressed={() => (mark().startsWith("on") ? "true" : undefined)} onClick={() => ok && parts.pick(k)}>
              {i + 1}{dt ? <i class={dt}></i> : null}
            </button>
          );
        })}
      </div>
    );
  }

  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); open(false); parts.dismiss?.(); return btn.focus(); }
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
    // a day outside the months on show brings its month in, at the side it came from
    const [ny, nm] = ym(next), { y, m } = at.peek(), lastShown = plus(y, m, count - 1);
    const idx = (a: { y: number; m: number }) => a.y * 12 + a.m, i = ny * 12 + nm;
    if (i < idx({ y, m })) go({ y: ny, m: nm, months: false });
    else if (i > idx(lastShown)) go({ ...plus(ny, nm, 1 - count), months: false });
    focusCell();
  };
  const over = (e: PointerEvent) => { const d = (e.target as HTMLElement).closest<HTMLElement>("[data-d]")?.dataset.d; parts.hover?.(d !== undefined && set.has(d) ? d : null); };

  /** One month (or the year of months) with its title row and its own ‹ › (each moves the months on show together). */
  const Month = ({ y, m, i, months }: { y: number; m: number; i: number; months: boolean }) => {
    const { y: y0, m: m0 } = at.peek(), end = plus(y0, m0, count - 1);
    const canBack = months ? Number(first.slice(0, 4)) < y : iso(y0, m0, 1) > first;
    const after = plus(end.y, end.m, 1), canFwd = months ? Number(last.slice(0, 4)) > y : iso(after.y, after.m, 1) <= last;
    // the first title also opens a year of months, for going back a long way in a few clicks
    const title = i === 0
      ? <button type="button" class="dp-title" aria-label={months ? "Show days" : "Show months"} title={months ? "Show days" : "Show months"}
          onClick={() => { go({ y, m, months: !months }); pop.querySelector<HTMLElement>(".dp-title")?.focus(); }}>{months ? y : monthName(y, m)}</button>
      : <span class="dp-title">{monthName(y, m)}</span>;
    return (
      <div class="dp-cal">
        <div class="dp-head">
          {title}
          <span class="dp-navs">
            <button type="button" class="dp-nav" data-nav="-1" aria-label={months ? "Previous year" : "Previous month"} disabled={!canBack} onClick={() => nav(-1)}><Ic name="left" /></button>
            <button type="button" class="dp-nav" data-nav="1" aria-label={months ? "Next year" : "Next month"} disabled={!canFwd} onClick={() => nav(1)}><Ic name="right" /></button>
          </span>
        </div>
        {months ? <Months y={y} /> : <Days y={y} m={m} />}
      </div>
    );
  };

  const pop = (
    <div class={{ "dp-pop": true, end: o.align === "end", wide: count === 2 }} role="dialog" aria-label={o.label} hidden={() => !shown.value}
      onKeyDown={keys} onPointerOver={parts.hover && over} onPointerLeave={parts.hover && (() => parts.hover!(null))}>
      <div class="dp-body">
        {parts.side}
        <div class="dp-cals">
          {() => {
            const { y, m, months } = at.value;
            if (months) return <Month y={y} m={m} i={0} months />;
            const fd = focusDay.peek();
            // the keyboard's day is in one of the months on show
            const inView = Array.from({ length: count }, (_, i) => plus(y, m, i)).some((a) => fd.startsWith(`${a.y}-${pad(a.m + 1)}`) && set.has(fd));
            if (!inView) { const a = plus(y, m, count - 1); focusDay.value = landing(a.y, a.m) || landing(y, m); }
            return Array.from({ length: count }, (_, i) => { const a = plus(y, m, i); return <Month y={a.y} m={a.m} i={i} months={false} />; });
          }}
        </div>
      </div>
      {parts.foot}
    </div>
  ) as HTMLElement;
  host.append(pop);

  function open(on: boolean) {
    shown.value = on;
    btn.setAttribute("aria-expanded", String(on));
    if (on) { focusDay.value = parts.start(); go({ ...firstShown(parts.start()), months: false }); focusCell(); }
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
  if (o.fixed) onDoc("scroll", (e) => { if (!pop.hidden && !pop.contains(e.target as Node)) { open(false); parts.dismiss?.(); } }, true);
  onDoc("pointerdown", (e) => { if (!pop.hidden && !host.contains(e.target as Node)) { open(false); parts.dismiss?.(); } });
  btn.addEventListener("click", () => open(pop.hidden !== false));
  return { open, first, last };
}

/** The pill that shows the choice and opens the calendar. */
const Pill = ({ label, text, none, onKeyDown }: { label: string; text: () => string; none?: () => boolean; onKeyDown?: (e: KeyboardEvent) => void }) => (
  <button type="button" class={() => ({ "dp-btn": true, "dp-none": !!none?.() })} aria-haspopup="dialog" aria-expanded="false" aria-label={label} onKeyDown={onKeyDown}>
    <span class="mono">{text}</span><Ic name="down" />
  </button>
) as HTMLButtonElement;

/** A shortcut in the left column, lit when it is the choice. */
const Item = ({ on, onClick, children }: { on: () => boolean; onClick: () => void; children?: Child }) => (
  <button type="button" class={() => ({ "dp-item": true, on: on() })} aria-pressed={() => String(on())} onClick={onClick}>{children}</button>
);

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
  const close = (d: string) => { p.open(false); btn.focus(); choose(d); };
  const p = popover(host, btn, o, {
    side: () => (
      <div class="dp-side">
        <Item on={() => value.value === last} onClick={() => close(last)}>Latest scan</Item>
        {o.days.length > 1 ? <Item on={() => value.value === o.days[o.days.length - 2]} onClick={() => close(o.days[o.days.length - 2])}>Scan before</Item> : null}
      </div>
    ),
    mark: (d) => (d === value.value ? "on" : ""),
    pick: close,
    start: () => value.peek(),
  });
}

const PRESETS: [string, number][] = [["Last 7", 7], ["Last 30", 30], ["Last 90", 90], ["All scans", 0]];

/** Pick a span of scans (or of days, with `free`): a shortcut, a first and a last day on the calendar, or typed. */
export function rangePicker(host: HTMLElement, o: RangeOpts) {
  // the choice in force, and the one being made in the open calendar (taken with Apply)
  const from = signal(o.from), to = signal(o.to);
  const pf = signal(o.from), pt = signal(o.to), custom = signal(false), anchor = signal<string | null>(null), over = signal<string | null>(null);
  const presets = o.presets ?? PRESETS;
  const last = o.days[o.days.length - 1];
  const presetFrom = (n: number) => (n ? o.days[Math.max(0, o.days.length - n)] : o.days[0]);
  const span = (): [string, string] => { const a = anchor.value, v = over.value; return a ? (v ? (v < a ? [v, a] : [a, v]) : [a, a]) : [pf.value, pt.value]; };
  const mark = (d: string): Mark => {
    const [a, b] = span();
    if (!a && !b) return "";
    if (d === a && d === b) return "on";
    if (d === a) return "on s";
    if (d === b) return "on e";
    return d > (a || "0") && d < (b || "9") ? "in" : "";
  };
  const pending = (f: string, t: string) => { pf.value = f; pt.value = t; anchor.value = null; over.value = null; };
  const apply = () => {
    if (anchor.peek()) return;
    from.value = pf.peek(); to.value = pt.peek();
    p.open(false); btn.focus(); o.onPick(from.peek(), to.peek());
  };
  const btn = Pill({
    label: o.label,
    text: () => (!from.value && !to.value ? o.any ?? "" : from.value === to.value ? from.value : `${from.value || "…"} – ${to.value || "…"}`),
    none: () => !from.value && !to.value,
  });
  // Opening always starts from the choice in force; this runs before the popover's own click handler opens it.
  btn.addEventListener("click", () => { pending(from.peek(), to.peek()); custom.value = false; });
  host.classList.add("dp");
  host.replaceChildren(btn);

  /** How many scans (or days) the span being made holds. */
  const size = () => {
    const [a, b] = span();
    if (!a && !b) return "";
    const n = o.days.filter((d) => d >= (a || "0") && d <= (b || "9")).length;
    return o.free ? `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"}` : `${n.toLocaleString("en-US")} ${n === 1 ? "scan" : "scans"}`;
  };

  /**
   * The bar under the calendar: the span being made and its size, Cancel and Apply. With Custom chosen, the span is
   * two boxes to type in instead (2026, 2026-12 or 2026-12-05; Enter takes it).
   */
  function Foot() {
    const box = (end: "from" | "to") => (
      <input type="text" value={() => (end === "from" ? span()[0] : span()[1])} placeholder={end} aria-label={`${o.label}, ${end}`}
        inputmode="numeric" maxlength="10" autocomplete="off" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (typed()) apply(); } }} onChange={typed} />
    ) as HTMLInputElement;
    const a = box("from"), b = box("to");
    // A box left empty leaves that end open (where `any` allows it).
    function typed(): boolean {
      const f = a.value.trim() ? typedDay(a.value, false) : "", t = b.value.trim() ? typedDay(b.value, true) : "";
      a.toggleAttribute("aria-invalid", f === null);
      b.toggleAttribute("aria-invalid", t === null);
      if (f === null || t === null || (!o.any && (!f || !t))) return false;
      pending(...((f && t && f > t ? [t, f] : [f, t]) as [string, string]));
      return true;
    }
    const text = () => { const [f, t] = span(); return !f && !t ? o.any ?? "" : f === t ? f : `${f || "…"} – ${t || "…"}`; };
    return (
      <div class="dp-foot">
        <span class="dp-span">
          {() => (custom.value ? <>{a}<span class="dp-arrow">–</span>{b}</> : <span class="mono">{text}</span>)}
          <span class="dp-size">{size}</span>
        </span>
        <span class="dp-acts">
          <button type="button" onClick={() => { p.open(false); btn.focus(); }}>Cancel</button>
          <button type="button" class="primary" disabled={() => !!anchor.value} onClick={apply}>Apply</button>
        </span>
      </div>
    );
  }

  // the first shortcut that gives the span is ticked (with few scans, several give the same one)
  const isPreset = (n: number) => !custom.value && !anchor.value && pt.value === last && presets.find(([, k]) => pf.value === presetFrom(k))?.[1] === n;
  const p = popover(host, btn, o, {
    side: () => (
      <div class="dp-side">
        {presets.map(([t, n]) => <Item on={() => isPreset(n)} onClick={() => { custom.value = false; pending(presetFrom(n), last); }}>{t}</Item>)}
        {o.any ? <Item on={() => !custom.value && !pf.value && !pt.value && !anchor.value} onClick={() => { custom.value = false; pending("", ""); }}>{o.any}</Item> : null}
        <Item on={() => custom.value} onClick={() => { custom.value = true; queueMicrotask(() => pop().querySelector<HTMLInputElement>(".dp-span input")?.focus()); }}>Custom</Item>
      </div>
    ),
    foot: () => <Foot />,
    mark,
    pick: (d) => {
      const a = anchor.peek();
      if (!a) { anchor.value = d; over.value = null; return; }
      pending(...((d < a ? [d, a] : [a, d]) as [string, string]));
      pop().querySelector<HTMLElement>(".dp-acts .primary")?.focus();
    },
    start: () => to.peek() || from.peek() || last,
    hover: (d) => { if (anchor.peek()) over.value = d; },
  });
  const pop = () => host.querySelector<HTMLElement>(".dp-pop")!;
  return { set(f: string, t: string) { from.value = f; to.value = t; } };
}
