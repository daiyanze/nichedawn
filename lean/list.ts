/**
 * <For>: a list whose rows stay. When the list changes, only rows that are new, gone or out of order are touched;
 * every other row keeps its elements, and with them the focus, the text being typed, the scroll and the selection.
 *
 *   <tbody>
 *     <For each={rows} key={(r) => r.id}>
 *       {(r, i) => <tr><td>{() => i.value + 1}</td><td>{() => r.value.name}</td></tr>}
 *     </For>
 *   </tbody>
 *
 * - each: the signal that holds the list, or a function that works it out ({() => rows.value.filter(...)}).
 * - key: what makes a row the same row in the next list. Without it, the item itself (the same object).
 * - The child runs once per row. r is a signal of the item and i of its place, because both can change while the
 *   row stays: read them in a function, {() => r.value.name}. What never changes for a key (the id) can be read
 *   once, r.value.id.
 * - A row can be one element (fastest), several, or whatever else JSX shows.
 *
 * A row's effects and onCleanup end when it leaves the list. Moving uses moveBefore where the browser has it, which
 * keeps an iframe, a playing video and the focus alive; elsewhere the focus is put back after the move.
 */
import { warn } from "./dev";
import { type Child, clear, type Node_, nodes, plan, read, refilled } from "./jsx-runtime";
import { currentOwner, fx, Owner, type ReadSignal, type Signal, signal, untrack } from "./reactive";

export interface ForProps<T> {
  each: ReadSignal<readonly T[]> | (() => readonly T[]);
  key?: (item: T) => unknown;
  children: (item: ReadSignal<T>, index: ReadSignal<number>) => Child;
}

interface Row<T> { key: unknown; item: Signal<T>; index: Signal<number> | null; owner: Owner; a: Node_; b: Node_ }

/** How a row is made: its nodes, new ones unless the server's are taken over (hydrate.ts). */
type Draw = (child: Child) => Node_[];

export function For<T>(props: ForProps<T>): Node_ {
  if (plan.make) return plan.make(For as never, props);
  const f = document.createDocumentFragment();
  const end = document.createTextNode("");
  f.append(end);
  forRows(props, end);
  return f;
}

/** Keeps the rows before end in step with the list. first: draws each row the first time, from what is there. */
export function forRows<T>({ each, key, children }: ForProps<T>, end: Node_, first?: Draw) {
  const up = currentOwner(), wantsIndex = children.length > 1;
  let rows: Row<T>[] = [];
  up?.add(() => { for (const r of rows) r.owner.stop(); rows = []; });

  const make = (x: T, i: number, draw: Draw): Row<T> => {
    const owner = new Owner(up), item = signal(x), index = wantsIndex ? signal(i) : null;
    try {
      const list = owner.run(() => draw(children(item, index!)));
      // a row that is not one element is held between two marks: what is in it may change
      if (!first && (list.length !== 1 || list[0].nodeType !== 1)) { list.unshift(document.createComment("")); list.push(document.createComment("")); }
      if (!first && list.length > 1) { const f = document.createDocumentFragment(); f.append(...list); }
      return { key: key ? key(x) : x, item, index, owner, a: list[0], b: list[list.length - 1] };
    } catch (e) { owner.stop(); throw e; }
  };
  const keep = (r: Row<T>, x: T, i: number) => { r.item.value = x; if (r.index) r.index.value = i; };
  const drop = (r: Row<T>) => { r.owner.stop(); clear(r.a, r.b.nextSibling); };

  fx(() => {
    const list = read(each) as readonly T[];
    untrack(() => update(list));
  });
  first = undefined;

  function update(list: readonly T[]) {
    if (first) { rows = list.map((x, i) => make(x, i, first!)); return; }
    const old = rows, n = list.length, m = old.length, parent = end.parentNode!;
    const same = (r: Row<T>, x: T) => Object.is(r.key, key ? key(x) : x);
    let start = 0, oldEnd = m, newEnd = n;
    while (start < oldEnd && start < newEnd && same(old[start], list[start])) start++;
    while (oldEnd > start && newEnd > start && same(old[oldEnd - 1], list[newEnd - 1])) { oldEnd--; newEnd--; }

    // the middle: which old row each new place takes, -1 for a new one
    const from: number[] = [];
    let moved = false, kept = 0;
    if (start < newEnd && start < oldEnd) {
      const at = new Map<unknown, number>(), seen = new Set<unknown>();
      for (let i = start; i < oldEnd; i++) if (!at.has(old[i].key)) at.set(old[i].key, i);
      let last = -1;
      for (let i = start; i < newEnd; i++) {
        const k = key ? key(list[i]) : list[i], o = at.get(k);
        if (seen.has(k)) warn(`<For> got the key ${String(k)} twice. Rows with the same key are drawn, but cannot be told apart: give a key that is different for every row.`);
        seen.add(k);
        if (o === undefined) from.push(-1);
        else { from.push(o); at.delete(k); kept++; if (o < last) moved = true; last = o; }
      }
    } else for (let i = start; i < newEnd; i++) from.push(-1);

    // new rows first: if one cannot be drawn, the list on screen is still whole
    const next: Row<T>[] = new Array(n), fresh: Row<T>[] = [];
    try {
      for (let i = start; i < newEnd; i++) {
        const o = from[i - start];
        if (o < 0) fresh.push((next[i] = make(list[i], i, nodes))); else next[i] = old[o];
      }
    } catch (e) { for (const r of fresh) r.owner.stop(); throw e; }
    for (let i = 0; i < start; i++) next[i] = old[i];
    for (let i = newEnd, o = oldEnd; i < n; i++, o++) next[i] = old[o];
    rows = next;

    // gone
    if (!kept && !start && oldEnd === m && m && old[0].a === parent.firstChild && end === parent.lastChild) {
      for (const r of old) r.owner.stop();
      parent.textContent = "";
      parent.appendChild(end);
    } else if (oldEnd - start > kept) {
      const stay = new Set(from);
      for (let o = start; o < oldEnd; o++) if (!stay.has(o)) drop(old[o]);
    }

    // in place, from the end: rows in the longest run already in order stay, the rest go before the row after them
    if (fresh.length && !kept) {
      // all new between the ends: in one piece
      const f = document.createDocumentFragment();
      for (const r of fresh) if (r.a === r.b) f.appendChild(r.a); else between(r.a, r.b, (x) => f.appendChild(x));
      parent.insertBefore(f, newEnd < n ? next[newEnd].a : end);
    } else if (fresh.length || moved) {
      const inOrder = moved ? longestRun(from) : null;
      const back = moved ? holdFocus(parent) : null;
      let ref: Node_ = newEnd < n ? next[newEnd].a : end, batch: DocumentFragment | null = null, batchTop: Node_ | null = null;
      const flush = () => { if (batch) { parent.insertBefore(batch, ref); ref = batchTop!; batch = null; } };
      let run = inOrder ? inOrder.length - 1 : -1;
      for (let i = newEnd - 1; i >= start; i--) {
        const r = next[i];
        if (from[i - start] < 0) {
          // neighbours that are new go in together
          batch ??= document.createDocumentFragment();
          const top = batch.firstChild;
          between(r.a, r.b, (x) => batch!.insertBefore(x, top));
          batchTop = r.a;
          continue;
        }
        flush();
        if (inOrder && (run < 0 || inOrder[run] !== i - start)) between(r.a, r.b, (x) => move(parent, x, ref));
        else run--;
        ref = r.a;
      }
      flush();
      back?.();
    }
    for (let i = 0; i < n; i++) if (i < start || i >= newEnd || from[i - start] >= 0) keep(next[i], list[i], i);
    refilled(parent);
  }
}

/** Calls put with each of a row's nodes, a to b, in order. */
function between(a: Node_, b: Node_, put: (n: Node_) => void) {
  for (let x: Node_ = a; ;) {
    const next = x.nextSibling;
    put(x);
    if (x === b) return;
    x = next!;
  }
}

type Movable = Node_ & { moveBefore?: (n: Node_, ref: Node_ | null) => void };
function move(parent: Node_, n: Node_, ref: Node_ | null) {
  if ((parent as Movable).moveBefore && parent.isConnected) (parent as Movable).moveBefore!(n, ref);
  else parent.insertBefore(n, ref);
}
/** The focused field under parent, to be focused again with its caret if a move took the focus away. */
function holdFocus(parent: Node_): (() => void) | null {
  const el = document.activeElement as (HTMLInputElement | null);
  if (!el || el === document.body || !parent.contains(el) || (parent as Movable).moveBefore) return null;
  let sel: [number | null, number | null] | null = null;
  try { sel = [el.selectionStart, el.selectionEnd]; } catch { /* a field without a caret */ }
  return () => {
    if (document.activeElement === el || !el.isConnected) return;
    el.focus({ preventScroll: true });
    if (sel && typeof sel[0] === "number") try { el.setSelectionRange(sel[0], sel[1]); } catch { /* the same */ }
  };
}

/** The places in from (old positions, -1 for none) of a longest rising run: the rows that need not move. */
function longestRun(from: number[]): number[] {
  const tails: number[] = [], prev = new Array<number>(from.length);
  for (let i = 0; i < from.length; i++) {
    const v = from[i];
    if (v < 0) continue;
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (from[tails[mid]] < v) lo = mid + 1; else hi = mid; }
    prev[i] = lo ? tails[lo - 1] : -1;
    tails[lo] = i;
  }
  let k = tails.length ? tails[tails.length - 1] : -1;
  for (let i = tails.length - 1; i >= 0; i--) { tails[i] = k; k = prev[k]; }
  return tails;
}
