/**
 * Putting components on the page.
 *
 *   const stop = render(el, () => <App />);     draws into el, in place of what was there
 *   const stop = hydrate(el, () => <App />);    takes over the HTML renderToString (server.ts) wrote for the same components
 *
 * hydrate keeps every element that is there and adds the listeners, the live parts, the refs and the effects. What
 * the reader did before the code arrived stays: a field typed in keeps its text and focus, and then gets an input and
 * a change event, so the signals behind it catch up. A text that differs is set right. If the elements differ, a message
 * says where and el is drawn again from scratch: the page is always right, only the head start is lost.
 *
 * Both run what they make as one unit: stop() ends its effects (the elements stay).
 */
import { warn } from "./dev";
import { Raw } from "./html";
import { bare, caught, type Child, clear, drawing, dress, live, type Node_, nodes, plan, Unlike } from "./jsx-runtime";
import { For, type ForProps, forRows } from "./list";
import { type Item, items, oneElement, Plan, planning, TEXT_ONLY } from "./plan";
import { batch, currentOwner, holdEffects, Owner, untrack } from "./reactive";

/** An owner that also ends with the page it was made in. */
function begin() {
  const up = currentOwner(), root = new Owner(up);
  up?.add(root);
  return root;
}

export function render(el: Element, fn: () => Child): () => void {
  const root = begin();
  el.replaceChildren(...root.run(() => untrack(() => nodes(fn()))));
  return () => root.stop();
}

/** The data dataTag(id, ...) (server.ts) put in the page. */
export const readData = <T>(id: string): T => JSON.parse(document.getElementById(id)?.textContent || "null") as T;

export function hydrate(el: Element, fn: () => Child): () => void {
  const root = begin(), touched = new Set([...el.querySelectorAll("input, textarea, select")].filter(changed));
  let after: (() => void)[] = [], wrong: Unlike | null = null;
  // a write made meanwhile redraws when everything is in place
  batch(() => {
    try {
      [, after] = holdEffects(() => planning(() => {
        plan.touched = touched;
        root.run(() => untrack(() => {
          at = el.firstChild;
          take(items(fn()));
          if (at) throw new Unlike(`${name(at)} is left over at the end`);
        }));
      }));
    } catch (e) {
      if (!(e instanceof Unlike)) { root.stop(); throw e; }
      wrong = e;
      root.stop();
    } finally { at = null; }
  });
  if (wrong) {
    warn(`the server's HTML is not what the components draw here (${(wrong as Unlike).message}), so it was drawn again. Give hydrate() the data the server had, and keep the time, the language and random numbers out of the first drawing.`);
    return render(el, fn);
  }
  for (const f of after) f();
  for (const f of touched) for (const type of ["input", "change"]) f.dispatchEvent(new Event(type, { bubbles: true }));
  return () => root.stop();
}

/** Did the reader change this field since the page came in? */
function changed(f: Element): boolean {
  if (f instanceof HTMLSelectElement) {
    const o = [...f.options];
    return o.some((x) => x.defaultSelected) ? o.some((x) => x.selected !== x.defaultSelected) : f.multiple ? f.selectedIndex >= 0 : f.selectedIndex > 0;
  }
  const i = f as HTMLInputElement;
  return i.type === "checkbox" || i.type === "radio" ? i.checked !== i.defaultChecked : i.type !== "file" && i.value !== i.defaultValue && i.type !== "range" && i.type !== "color" || (i.type === "file" && !!i.value);
}

/** The next node of the server's HTML to be matched, among the children of the element being walked. */
let at: Node_ | null = null;

const name = (n: Node_ | null) => (!n ? "nothing" : n.nodeType === 1 ? `<${(n as Element).localName}>` : n.nodeType === 3 ? `the text ${JSON.stringify((n as Text).data.slice(0, 30))}` : "a mark");
const isMark = (n: Node_ | null, m: string) => n?.nodeType === 8 && (n as Comment).data === m;
const isOpen = (n: Node_ | null) => isMark(n, "[") || isMark(n, "[!");

/** The mark that opens a place, stepped over, and the one that closes it. */
function place(): [open: Node_, close: Node_] {
  const open = at;
  if (!isOpen(open)) throw new Unlike(`expected a live part, found ${name(open)}`);
  let depth = 1, n = open!.nextSibling;
  for (; n; n = n.nextSibling) {
    if (isOpen(n)) depth++;
    else if (isMark(n, "]") && !--depth) break;
  }
  if (!n) throw new Unlike("a live part has no end");
  at = open!.nextSibling;
  return [open!, n];
}
function leave(close: Node_) {
  if (at !== close) throw new Unlike(`${name(at)} is left over in a live part`);
  at = close.nextSibling;
}

function take(list: Item[]) {
  for (const x of list) {
    if (typeof x === "string") {
      if (at?.nodeType !== 3) throw new Unlike(`expected the text ${JSON.stringify(x.slice(0, 30))}, found ${name(at)}`);
      if ((at as Text).data !== x) (at as Text).data = x;
      at = at.nextSibling;
    } else if (x instanceof Raw) at = place()[1].nextSibling;
    else if (!(x instanceof Plan)) takeLive(x.live);
    else if (typeof x.type === "string") takeElement(x.type, x);
    else if (x.type === (For as unknown)) takeRows(x.props as unknown as ForProps<unknown>);
    else {
      const [start, end] = place(), parent = end.parentNode!;
      if (isMark(start, "[!")) {
        clear(start, end);
        for (const n of drawing(() => caught(x.props as never))) parent.insertBefore(n, end);
        at = end.nextSibling;
        continue;
      }
      caught(x.props as never, { start, end, fill: (v) => take(items(v)) });
      // drawing it failed here but not on the server: what it shows now is its own
      if (at !== end) at = end;
      leave(end);
    }
  }
}

function takeElement(type: string, p: Plan) {
  const el = at as Element | null, tag = bare(type);
  if (el?.nodeType !== 1 || el.localName !== tag) throw new Unlike(`expected <${tag}>, found ${name(el)}`);
  dress(el, type, p.props, false, () => {
    const c = p.props.children;
    if (TEXT_ONLY.test(type)) { if (c !== undefined && typeof c !== "string") el.replaceChildren(...nodes(c)); return; }
    const list = items(c);
    if (list.length === 1 && list[0] instanceof Raw) return;
    at = el.firstChild;
    take(list);
    if (at) throw new Unlike(`${name(at)} is left over in <${tag}>`);
  });
  at = el.nextSibling;
}

function takeLive(fn: (() => unknown) | { value: unknown }) {
  const [, end] = place();
  let text = at as Text;
  // a lone text is the place's own text; else the place gets an empty one, as if drawn here
  if (at!.nodeType !== 3 || at!.nextSibling !== end) end.parentNode!.insertBefore((text = document.createTextNode("")), at);
  live(fn, {
    text, end,
    fill(v) {
      if (typeof v === "string" || typeof v === "number") {
        if (text.data !== String(v)) text.data = String(v);
        if (at === text) at = text.nextSibling;
      } else take(items(v));
    },
  });
  leave(end);
}

function takeRows(p: ForProps<unknown>) {
  const [open, end] = place();
  forRows(p, end, (child) => {
    const list = items(child);
    if (oneElement(list)) { const el = at!; take(list); return [el]; }
    const [a, b] = place();
    take(list);
    leave(b);
    return [a, b];
  });
  leave(end);
  (open as ChildNode).remove();
}
