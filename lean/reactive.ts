/**
 * Reactivity in about 100 lines: values that redraw what shows them when they change.
 *
 *   const count = signal(0)              read count.value, write count.value = 1
 *   const double = computed(() => count.value * 2)
 *   effect(() => label.textContent = `${double.value}`)   runs now, and again whenever count changes
 *   batch(() => { a.value = 1; b.value = 2 })            effects run once, after both writes
 *
 * For a block of HTML: mount(el, () => html`...`) redraws el whenever a signal it read changes;
 * bindValue(input, sig) keeps a form control and a signal in step both ways.
 * An effect returns a stop function; one made inside a page stops on its own when the page is left (see scope()).
 */
import { oops } from "./dev";

type Fx = { run: () => void; deps: Set<Set<Fx>>; stopped: boolean; depth: number };

let current: Fx | null = null;
let batching = 0;
const queued = new Set<Fx>();
/** Effects made while a scope is open, so the router can stop them all when the page they belong to is left. */
let collecting: (() => void)[] | null = null;

export interface Signal<T> { value: T; peek(): T; subscribe(fn: (v: T) => void): () => void }
export interface ReadSignal<T> { readonly value: T; peek(): T; subscribe(fn: (v: T) => void): () => void }

function track(subs: Set<Fx>) {
  if (!current) return;
  subs.add(current);
  current.deps.add(subs);
}
function trigger(subs: Set<Fx>) {
  for (const fx of [...subs]) {
    if (batching) queued.add(fx);
    else fx.run();
  }
}

export function signal<T>(initial: T, equals: (a: T, b: T) => boolean = Object.is): Signal<T> {
  let v = initial;
  const subs = new Set<Fx>();
  const s: Signal<T> = {
    get value() { track(subs); return v; },
    set value(next: T) {
      if (equals(v, next)) return;
      v = next;
      trigger(subs);
    },
    peek: () => v,
    subscribe: (fn) => effect(() => fn(s.value)),
  };
  return s;
}

export function computed<T>(fn: () => T): ReadSignal<T> {
  const out = signal<T>(undefined as T);
  // owned by no page: lives as long as the signals it reads
  const prev = collecting;
  collecting = null;
  effect(() => { out.value = fn(); });
  collecting = prev;
  return out;
}

export function effect(fn: () => void): () => void {
  const fx: Fx = {
    deps: new Set(), stopped: false, depth: 0,
    run() {
      if (fx.stopped) return;
      // an effect that writes a signal it also reads starts itself again, without end
      if (fx.depth > 50) throw oops("an effect changed a signal it also reads, so it kept running itself again. Read that signal with .peek() inside the effect, or move the write out of it.");
      for (const d of fx.deps) d.delete(fx);
      fx.deps.clear();
      const prev = current;
      current = fx;
      fx.depth++;
      try { fn(); } finally { current = prev; fx.depth--; }
    },
  };
  fx.run();
  const stop = () => { fx.stopped = true; for (const d of fx.deps) d.delete(fx); fx.deps.clear(); };
  collecting?.push(stop);
  return stop;
}

/** Run fn without its reads making the running effect depend on them (a component's own body, say). */
export function untrack<T>(fn: () => T): T {
  const prev = current;
  current = null;
  try { return fn(); } finally { current = prev; }
}

export function batch(fn: () => void) {
  batching++;
  try { fn(); } finally {
    if (--batching === 0) {
      const all = [...queued];
      queued.clear();
      all.forEach((fx) => fx.run());
    }
  }
}

/** Run fn and collect every effect it makes; the returned function stops them all. The router opens one per page. */
export function scope(fn: () => void): () => void {
  const prev = collecting, mine: (() => void)[] = [];
  collecting = mine;
  try { fn(); } finally { collecting = prev; }
  return () => mine.splice(0).forEach((s) => s());
}
/**
 * A scope that stays open across awaits, until closed: what the router opens for each page, so effects made
 * after the page's data arrives belong to it too. Only one is open at a time; opening one ends the last.
 */
export function openScope(): [stop: () => void, close: () => void] {
  const mine: (() => void)[] = [];
  collecting = mine;
  return [() => mine.splice(0).forEach((s) => s()), () => { if (collecting === mine) collecting = null; }];
}

/**
 * Run fn when the current page is left (or the scope it was made in is stopped): destroy a third-party widget,
 * clear a timer, remove a listener on window. Outside any scope it does nothing.
 */
export function onCleanup(fn: () => void) {
  collecting?.push(fn);
}

/** Redraw el from render() whenever a signal it read changes. render returns HTML (a string or html``). */
export function mount(el: Element, render: () => unknown) {
  return effect(() => { el.innerHTML = String(render()); });
}

/**
 * A form control and a signal, kept in step both ways: typing writes the signal, writing the signal updates
 * the control. Checkboxes hold a boolean, number and range inputs a number, everything else a string.
 */
export function bindValue(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, s: Signal<string> | Signal<number> | Signal<boolean>) {
  const box = el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio");
  const num = el instanceof HTMLInputElement && (el.type === "number" || el.type === "range");
  const read = () => (box ? (el as HTMLInputElement).checked : num ? (el as HTMLInputElement).valueAsNumber : el.value);
  const write = (v: unknown) => {
    if (box) (el as HTMLInputElement).checked = Boolean(v);
    else if (String(el.value) !== String(v)) el.value = String(v);
  };
  const on = () => ((s as Signal<unknown>).value = read());
  el.addEventListener(box || el instanceof HTMLSelectElement ? "change" : "input", on);
  const stop = effect(() => write(s.value));
  return () => { stop(); el.removeEventListener("input", on); el.removeEventListener("change", on); };
}
