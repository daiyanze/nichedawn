/**
 * A command palette: a box in the middle of the window with a line to type in and a list under it.
 * Arrow keys move, Enter runs, Escape or a click outside closes, focus goes back where it was.
 * The app gives the items for what was typed; rank() helps order them.
 *
 * Classes for lean.css: .pal (the dimmed backdrop), .pal-box, .pal-list, .pal-group, .pal-item, .pal-name.
 */
import { esc } from "../html";
import { stepKey } from "./dom";

export interface PaletteItem {
  group: string;
  label: string;
  /** A key to show at the right, e.g. "G T". */
  hint?: string;
  /** Bold text after the label, e.g. what was typed in "Search for <b>…</b>". */
  tail?: string;
  /** The label is data (a name, a search term), not words of the app: page translators leave it alone. */
  data?: boolean;
  run: () => void;
}

export interface PaletteOptions {
  /** The items for what was typed (trimmed; "" when empty). Called on every keystroke. */
  items: (query: string) => PaletteItem[];
  placeholder?: string;
  /** Called each time it opens: start loading what the items need. Call redraw() when it arrives. */
  onOpen?: () => void;
  /** Where focus goes on close when the element that had it is gone. */
  home?: HTMLElement;
  /** Most items shown. Default 40. */
  max?: number;
}

export interface Palette { open(): void; close(refocus?: boolean): void; toggle(): void; isOpen(): boolean; redraw(): void; query(): string }

/**
 * Where one of the names matches q (already lower case): 0 at the start, 1 inside, -1 not at all.
 * Use it to filter and sort: items.map(i => [rank([i.label], q), i]).filter(([r]) => r >= 0).sort(...).
 */
export function rank(names: string[], q: string) {
  const ns = names.map((n) => n.toLowerCase());
  return ns.some((n) => n.startsWith(q)) ? 0 : ns.some((n) => n.includes(q)) ? 1 : -1;
}

/** The items that match q, best first, by rank() over namesOf(item) (default: its label). */
export function filterRanked<T extends { label: string }>(all: T[], q: string, namesOf: (it: T) => string[] = (it) => [it.label]) {
  const lq = q.toLowerCase();
  return all.map((it) => [rank(namesOf(it), lq), it] as const).filter(([r]) => r >= 0).sort((a, b) => a[0] - b[0]).map(([, it]) => it);
}

export function createPalette(o: PaletteOptions): Palette {
  const max = o.max ?? 40;
  const root = document.createElement("div");
  root.className = "pal";
  root.hidden = true;
  const ph = esc(o.placeholder ?? "Type a command");
  root.innerHTML = `<div class="pal-box" role="dialog" aria-modal="true" aria-label="Command palette">
<input type="text" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="${ph}" aria-label="${ph}">
<div class="pal-list" id="pal-list" role="listbox"></div></div>`;
  document.body.append(root);
  const input = root.querySelector("input")!, list = root.querySelector<HTMLElement>(".pal-list")!;
  let shown: PaletteItem[] = [], at = 0, back: HTMLElement | null = null;

  function draw() {
    shown = o.items(input.value.trim()).slice(0, max);
    at = 0;
    let group = "";
    list.innerHTML = shown.map((it, i) => {
      const head = it.group !== group ? `<div class="pal-group">${esc((group = it.group))}</div>` : "";
      const name = `<span${it.data ? ' translate="no"' : ""}>${esc(it.label)}</span>${it.tail ? ` <b translate="no">${esc(it.tail)}</b>` : ""}`;
      return `${head}<div class="pal-item" role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === 0}"><span class="pal-name">${name}</span>${it.hint ? `<kbd translate="no">${esc(it.hint)}</kbd>` : ""}</div>`;
    }).join("");
    input.setAttribute("aria-activedescendant", shown.length ? "pal-0" : "");
  }
  function move(to: number) {
    at = to;
    list.querySelectorAll(".pal-item").forEach((el, i) => el.setAttribute("aria-selected", String(i === at)));
    list.querySelector(`#pal-${at}`)?.scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", `pal-${at}`);
  }
  function open() {
    if (!root.hidden) return;
    back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.hidden = false;
    input.value = "";
    draw();
    input.focus();
    o.onOpen?.();
  }
  function close(refocus = true) {
    if (root.hidden) return;
    root.hidden = true;
    if (refocus) (back?.isConnected ? back : o.home ?? document.body).focus({ preventScroll: true });
  }
  function run(i: number) {
    const it = shown[i];
    if (!it) return;
    close(false);
    it.run();
  }
  input.addEventListener("input", draw);
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    // Home and End move the caret while there is text
    const to = input.value && (e.key === "Home" || e.key === "End") ? null : stepKey(e.key, at, shown.length);
    if (to !== null) { e.preventDefault(); move(to); }
    else if (e.key === "Enter") { e.preventDefault(); run(at); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") e.preventDefault();
  });
  list.addEventListener("pointermove", (e) => {
    const el = (e.target as Element).closest<HTMLElement>(".pal-item");
    if (el && Number(el.dataset.i) !== at) move(Number(el.dataset.i));
  });
  list.addEventListener("click", (e) => {
    const el = (e.target as Element).closest<HTMLElement>(".pal-item");
    if (el) run(Number(el.dataset.i));
  });
  // Closed by the click, not by the press before it: with the backdrop gone at the press, the click that follows
  // would land on the page under it. The press must start there too: selecting text may end beside the box.
  let pressed: EventTarget | null = null;
  root.addEventListener("pointerdown", (e) => { pressed = e.target; });
  root.addEventListener("click", (e) => { if (e.target === root && pressed === root) close(); });

  return {
    open, close, isOpen: () => !root.hidden,
    toggle: () => (root.hidden ? open() : close()),
    redraw: () => { if (!root.hidden) draw(); },
    query: () => input.value.trim(),
  };
}
