/**
 * Reactivity: values that redraw what shows them when they change.
 *
 *   const count = signal(0)              read count.value, write count.value = 1
 *   const double = computed(() => count.value * 2)
 *   effect(() => label.textContent = `${double.value}`)   runs now, and again whenever count changes
 *   batch(() => { a.value = 1; b.value = 2 })            effects run once, after both writes
 *   const isOpen = selector(openId)                       isOpen(id): a list of 1,000 redraws two rows, not all
 *
 * For a block of HTML: mount(el, () => html`...`) redraws el whenever a signal it read changes;
 * bindValue(input, sig) keeps a form control and a signal in step both ways.
 * An effect returns a stop function; one made inside a page stops on its own when the page is left (see scope()).
 *
 * How it works. A write marks what depends on it and then runs the marked effects, each at most once, the outer
 * ones first (an effect made inside another has the later number). An effect or a computed looks at the version
 * of each thing it read before running again, so a computed that comes out the same stops the change there, and
 * nothing ever sees half of a change. A computed nobody watches holds on to nothing: it is worked out when read.
 */
import { oops } from "./dev";

export interface Signal<T> { value: T; peek(): T; subscribe(fn: (v: T) => void): () => void }
export interface ReadSignal<T> { readonly value: T; peek(): T; subscribe(fn: (v: T) => void): () => void }

/** What reads signals: an effect or a computed. at counts the reads of the run going on. */
interface Reader { deps: Source[]; vers: number[]; at: number; old: Source[] | null; notify(): void }

let current: Reader | null = null;
let batching = 0;
/** Goes up with every write anywhere: a computed read twice in between need not look at its sources again. */
let writes = 0;
let made = 0;
let queue: Fx[] = [];

/** Something with a version that readers watch: a signal or a computed. */
export class Source {
  ver = 0;
  /** Who watches: most have one, which is kept as it is; more make a set. */
  protected subs: Reader | Set<Reader> | undefined;
  protected tell() {
    const s = this.subs;
    if (s instanceof Set) for (const r of s) r.notify(); else s?.notify();
  }
  /** Bring the version up to date (a computed). */
  refresh() {}
  watch(r: Reader) {
    const s = this.subs;
    if (!s) this.subs = r;
    else if (s instanceof Set) s.add(r);
    else if (s !== r) this.subs = new Set([s, r]);
  }
  unwatch(r: Reader) {
    const s = this.subs;
    if (s === r) this.subs = undefined;
    else if (s instanceof Set && s.delete(r) && !s.size) this.subs = undefined;
  }
}

/** Note that the running reader read s. In a run like the last one this writes nothing but a number. */
function track(s: Source) {
  const r = current;
  if (!r) return;
  const i = r.at;
  if (!r.old && r.deps[i] === s) r.vers[i] = s.ver;
  else {
    // read twice in a row: once is enough
    if (i && r.deps[i - 1] === s) return;
    r.old ??= r.deps.splice(i);
    r.deps[i] = s;
    r.vers[i] = s.ver;
    s.watch(r);
  }
  r.at = i + 1;
}

/** Run fn with its reads noted down for r. */
function reading<T>(r: Reader, fn: () => T): T {
  const prev = current;
  current = r;
  r.at = 0;
  try { return fn(); } finally {
    current = prev;
    const gone = r.old ?? (r.at < r.deps.length ? r.deps.splice(r.at) : null);
    r.old = null;
    if (gone?.length) {
      const still = new Set(r.deps);
      for (const s of gone) if (!still.has(s)) s.unwatch(r);
    }
  }
}

/** Did anything r read change? Looked at in the order it was read, so a later read that no longer applies is not worked out. */
function stale(r: Reader): boolean {
  for (let i = 0; i < r.deps.length; i++) {
    const s = r.deps[i];
    s.refresh();
    if (s.ver !== r.vers[i]) return true;
  }
  return false;
}

class Sig<T> extends Source implements Signal<T> {
  constructor(private v: T, private equals: (a: T, b: T) => boolean) { super(); }
  get value() { track(this); return this.v; }
  set value(next: T) {
    if (this.equals(this.v, next)) return;
    this.v = next;
    this.ver++;
    writes++;
    if (!this.subs) return;
    batching++;
    this.tell();
    settle();
  }
  peek() { return this.v; }
  subscribe(fn: (v: T) => void) { return effect(() => fn(this.value)); }
}

class Computed<T> extends Source implements Reader, ReadSignal<T> {
  deps: Source[] = []; vers: number[] = []; at = 0; old: Source[] | null = null;
  private v: T | undefined;
  private failed = false;
  private err: unknown;
  private marked = true;
  private running = false;
  private seen = -1;
  constructor(private fn: () => T) { super(); }
  notify() {
    if (this.marked) return;
    this.marked = true;
    this.tell();
  }
  override refresh() {
    if (this.running) throw oops("a computed reads itself, straight or through another one. Break the circle: one of them has to read a plain signal instead.");
    if (this.subs ? !this.marked : this.seen === writes) return;
    this.marked = false;
    this.seen = writes;
    this.running = true;
    // made for no page: what it reads is not tied to the page that happened to read it first
    const prevOwner = owner;
    owner = null;
    try {
      if (this.ver && !stale(this)) return;
      let v: T | undefined, err: unknown, failed = false;
      try { v = reading(this, this.fn); } catch (e) { err = e; failed = true; }
      if (!this.ver || failed || this.failed || !Object.is(v, this.v)) this.ver++;
      this.v = v; this.err = err; this.failed = failed;
    } finally {
      owner = prevOwner;
      this.running = false;
      if (!this.subs) for (const s of this.deps) s.unwatch(this);
    }
  }
  // watched only while something watches it
  override watch(r: Reader) {
    if (!this.subs) for (const s of this.deps) s.watch(this);
    super.watch(r);
  }
  override unwatch(r: Reader) {
    super.unwatch(r);
    if (!this.subs) for (const s of this.deps) s.unwatch(this);
  }
  get value(): T { this.refresh(); track(this); return this.result(); }
  peek(): T { this.refresh(); return this.result(); }
  private result() { if (this.failed) throw this.err; return this.v as T; }
  subscribe(fn: (v: T) => void) { return effect(() => fn(this.value)); }
}

export const signal = <T>(initial: T, equals: (a: T, b: T) => boolean = Object.is): Signal<T> => new Sig(initial, equals);
export const computed = <T>(fn: () => T): ReadSignal<T> => new Computed(fn);

// ---------------------------------------------------------------- who owns an effect

/**
 * What an effect, a page or a row of a list made: stopped together. fails is set by <Catch>: errors of the
 * effects below go to the nearest one above them.
 */
export class Owner {
  kids: (Owner | (() => void))[] | undefined;
  fails: ((e: unknown) => void) | undefined;
  /** Set by a context (parts.ts): its value for everything below. */
  gives: Map<unknown, unknown> | undefined;
  constructor(public up: Owner | null) {}
  add(k: Owner | (() => void)) { (this.kids ??= []).push(k); }
  stop() {
    const kids = this.kids;
    if (!kids) return;
    this.kids = undefined;
    for (const k of kids) if (typeof k === "function") k(); else k.stop();
  }
  /** Run fn with what it makes belonging to this. */
  run<T>(fn: () => T): T {
    const prev = owner;
    owner = this;
    try { return fn(); } finally { owner = prev; }
  }
}
/** Where effects made now belong. The router opens one per page and stops it when the page is left. */
let owner: Owner | null = null;
export const currentOwner = () => owner;

class Fx extends Owner implements Reader {
  deps: Source[] = []; vers: number[] = []; at = 0; old: Source[] | null = null;
  id = ++made;
  queued = false;
  stopped = false;
  constructor(private fn: () => void, up: Owner | null) { super(up); }
  notify() {
    if (this.queued || this.stopped) return;
    this.queued = true;
    queue.push(this);
  }
  go() {
    // what the last run made (effects, onCleanup) goes before the next
    if (this.kids) super.stop();
    this.run(() => reading(this, this.fn));
  }
  override stop() {
    if (this.stopped) return;
    this.stopped = true;
    for (const s of this.deps) s.unwatch(this);
    this.deps = [];
    super.stop();
  }
}

/** End of a write or a batch: run what it marked, until nothing is left. */
function settle() {
  if (batching > 1) { batching--; return; }
  const errors: unknown[] = [];
  try {
    for (let round = 0; queue.length; round++) {
      const now = queue;
      queue = [];
      if (now.length > 1) now.sort((a, b) => a.id - b.id);
      for (const fx of now) {
        fx.queued = false;
        if (fx.stopped) continue;
        // an effect that writes a signal it also reads starts itself again, without end
        if (round > 100) {
          fx.stop();
          errors.push(oops("an effect changed a signal it also reads, so it kept running itself again. Read that signal with .peek() inside the effect, or move the write out of it."));
          continue;
        }
        try { if (stale(fx)) fx.go(); } catch (e) { fail(e, fx.up, errors); }
      }
    }
  } finally { batching--; }
  // the others have run by now: one failing effect does not keep the rest of the page from updating
  if (errors.length) {
    for (const e of errors.slice(1)) console.error(e);
    throw errors[0];
  }
}
/** An error in an effect goes to the nearest <Catch> above it, else to whoever made the change. */
function fail(e: unknown, from: Owner | null, errors: unknown[]) {
  for (let o = from; o; o = o.up) {
    if (!o.fails) continue;
    try { o.fails(e); return; } catch (e2) { e = e2; }
  }
  errors.push(e);
}

/** effect() for lean's own parts: never put off, and handed back as the object. */
export function fx(fn: () => void): Fx {
  const f = new Fx(fn, owner);
  owner?.add(f);
  batching++;
  try { f.go(); } catch (e) {
    f.stop();
    // what it wrote before it failed still reaches the others
    try { settle(); } catch (e2) { console.error(e2); }
    throw e;
  }
  settle();
  return f;
}

/**
 * While server HTML is written, or taken over in the browser (server.ts, hydrate.ts), the elements a component's
 * effects work on are not there yet: they are kept here, run once the page is whole, and dropped on the server.
 */
let later: (() => void)[] | null = null;
export function holdEffects<T>(fn: () => T): [T, (() => void)[]] {
  const prev = later, mine: (() => void)[] = (later = []);
  try { return [fn(), mine]; } finally { later = prev; }
}

export function effect(fn: () => void): () => void {
  if (!later) { const f = fx(fn); return () => f.stop(); }
  const at = new Owner(owner);
  let gone = false;
  owner?.add(at);
  at.add(() => { gone = true; });
  later.push(() => { if (!gone) at.run(() => fx(fn)); });
  return () => at.stop();
}

/** Run fn once what is being drawn is in the document: to measure, focus or scroll. Not run if it is gone by then, nor on the server. */
export function onMount(fn: () => void) {
  let gone = false;
  onCleanup(() => { gone = true; });
  const at = owner, go = () => queueMicrotask(() => { if (!gone) { if (at) at.run(fn); else fn(); } });
  if (later) later.push(go); else go();
}

/** Run fn without its reads making the running effect depend on them (a component's own body, say). */
export function untrack<T>(fn: () => T): T {
  const prev = current;
  current = null;
  try { return fn(); } finally { current = prev; }
}

export function batch(fn: () => void) {
  batching++;
  try { fn(); } finally { settle(); }
}

class Pick<T> extends Sig<boolean> {
  constructor(on: boolean, private keys: Map<T, Pick<T>>, private key: T) { super(on, Object.is); }
  // a row that is gone leaves no entry behind
  override unwatch(r: Reader) {
    super.unwatch(r);
    if (!this.subs && this.keys.get(this.key) === this) this.keys.delete(this.key);
  }
}
/**
 * One of many: const isOpen = selector(openId), then isOpen(row.id) in each row. Changing openId redraws the row
 * that was open and the one that is now; reading openId.value === row.id in each would redraw them all.
 */
export function selector<T>(s: ReadSignal<T>): (key: T) => boolean {
  const keys = new Map<T, Pick<T>>();
  let now = s.peek();
  effect(() => {
    const next = s.value, was = now;
    if (Object.is(was, next)) return;
    now = next;
    const off = keys.get(was), on = keys.get(next);
    if (off) off.value = false;
    if (on) on.value = true;
  });
  return (key) => {
    if (!current) return Object.is(s.peek(), key);
    let k = keys.get(key);
    if (!k) keys.set(key, (k = new Pick(Object.is(now, key), keys, key)));
    return k.value;
  };
}

/** Run fn and collect every effect it makes; the returned function stops them all. */
export function scope(fn: () => void): () => void {
  const o = new Owner(owner);
  o.run(fn);
  return () => o.stop();
}
/**
 * A scope that stays open across awaits, until closed: what the router opens for each page, so effects made
 * after the page's data arrives belong to it too. Only one is open at a time; opening one ends the last.
 */
export function openScope(): [stop: () => void, close: () => void] {
  const o = (owner = new Owner(null));
  return [() => o.stop(), () => { if (owner === o) owner = null; }];
}

/**
 * Run fn when what it was made in goes: the page is left, the row leaves its <For>, the effect runs again. Destroy
 * a third-party widget, clear a timer, remove a listener on window. Outside any of them it does nothing.
 */
export function onCleanup(fn: () => void) {
  owner?.add(fn);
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
