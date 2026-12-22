/**
 * JSX for lean: tags become real DOM nodes, made once. Nothing is diffed; what changes is said where it changes.
 *
 *   <th class={{ sort: true, n: col.num }} onClick={() => resort(col)}>{col.label}</th>
 *
 * - A tag is an element; a function is a component, called once with its props: (props) => JSX.
 * - class takes a string, an object of names to on/off, or a list of those. style takes a string or an object.
 * - onClick, onKeyDown, onPointerMove, onInput ... add a listener ("on" taken off, the rest in lower case).
 * - ref={(el) => ...} gets the element as it is made, typed as that tag.
 * - Attributes use their HTML names: class, for, tabindex, colspan, aria-*, data-*. true sets an empty one,
 *   false, null and undefined leave it out. value, checked and selected are set as properties.
 * - Children: text, numbers, nodes, lists of them; null, undefined, false and true are left out. A Raw from
 *   html`` or raw() is HTML you trust (a table cell built as a string): it is parsed into nodes.
 *
 * Live parts: give a function (or a signal) instead of a value, and that one attribute or that one child is
 * redrawn when a signal it read changes (reactive.ts), nothing around it:
 *
 *   <p hidden={() => count.value > 0}>None</p>
 *   <tbody>{() => rows.value.map((r) => <Row row={r} />)}</tbody>
 *
 * Inside a page those effects stop when the page is left, like every effect a page makes.
 *
 * Set up once per project, in tsconfig.json: "jsx": "react-jsx", "jsxImportSource": "lean", and
 * "paths": { "lean/jsx-runtime": ["<path to lean>/jsx-runtime.ts"], "lean/jsx-dev-runtime": [same] }.
 * Bun reads the same settings when it bundles. SVG drawn as strings (charts) stays a string: pass it as raw().
 */
import { oops, peekAt, warn } from "./dev";
import { Raw } from "./html";
import { effect, onCleanup, scope, untrack } from "./reactive";

/** What a JSX expression is: an element, a text, or several nodes (a fragment). */
export type Node_ = globalThis.Node;
export type Child = Node_ | string | number | bigint | boolean | null | undefined | Raw | Child[] | (() => Child) | { readonly value: unknown; peek(): unknown };
export type ClassValue = string | null | undefined | false | Record<string, unknown> | ClassValue[];

type Live<T> = T | (() => T) | { readonly value: T; peek(): T };
type AttrValue = string | number | boolean | null | undefined;

/** The classes on: "a b", { a: true, b: false }, ["a", { b: x }]. */
export function cls(v: ClassValue): string {
  if (!v) return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(cls).filter(Boolean).join(" ");
  return Object.keys(v).filter((k) => v[k]).join(" ");
}

const isLive = (v: unknown): v is (() => unknown) | { value: unknown; peek(): unknown } =>
  typeof v === "function" || (typeof v === "object" && v !== null && "peek" in v && "value" in v);
const read = (v: unknown) => (typeof v === "function" ? (v as () => unknown)() : (v as { value: unknown }).value);

const UNITLESS = /^(opacity|z-index|flex|flex-grow|flex-shrink|order|line-height|font-weight|zoom|scale)$/;
/** Where value is what was typed, a property; elsewhere (an <option>) it is the attribute. */
const FIELD = /^(INPUT|TEXTAREA|SELECT)$/;
const PROPS = new Set(["value", "checked", "selected", "indeterminate"]);

function setAttr(el: Element, name: string, v: unknown) {
  if (name === "class") {
    const c = cls(v as ClassValue);
    if (c) el.setAttribute("class", c); else el.removeAttribute("class");
  } else if (name === "style" && v && typeof v === "object") {
    el.removeAttribute("style");
    for (const [k, x] of Object.entries(v)) {
      if (x === null || x === undefined || x === false) continue;
      const name = k.startsWith("--") ? k : k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
      // a bare number is pixels, as in React, except where CSS takes a plain number
      (el as HTMLElement).style.setProperty(name, typeof x === "number" && !name.startsWith("--") && !UNITLESS.test(name) ? `${x}px` : String(x));
    }
  } else if (PROPS.has(name) && name in el && (name !== "value" || FIELD.test(el.tagName))) {
    const now = (el as unknown as Record<string, unknown>)[name], next = name === "value" ? String(v ?? "") : Boolean(v);
    // setting the same value again would move the caret of a field being typed in
    if (now !== next) (el as unknown as Record<string, unknown>)[name] = next;
  } else if (v === true) el.setAttribute(name, "");
  else if (v === false || v === null || v === undefined) el.removeAttribute(name);
  else el.setAttribute(name, String(v));
}

/** The nodes of a child, flattened, with live parts given their own place. */
function nodes(c: Child, out: Node_[] = []): Node_[] {
  if (c === null || c === undefined || c === false || c === true) return out;
  if (Array.isArray(c)) { for (const x of c) nodes(x, out); return out; }
  if (c instanceof Raw) {
    const t = document.createElement("template");
    t.innerHTML = c.value;
    out.push(...t.content.childNodes);
    return out;
  }
  if (isLive(c)) { out.push(live(c)); return out; }
  if (typeof c === "object") {
    if (c instanceof Promise) throw oops("a Promise was given as a child. JSX draws now and cannot wait: await the data first, or keep it in a signal and give a function, {() => rows.value.map(...)}.");
    if (typeof (c as { nodeType?: unknown }).nodeType !== "number") throw oops(`${peekAt(c)} is not something JSX can show. Give text, a number, a node or a list of them: a field of it ({x.name}) or a component (<Row row={x} />).`);
    out.push(c as Node_);
    return out;
  }
  // text next to text is one text node, as in HTML: `{n} users` reads as "3 users", whole, to code that reads
  // the page by its text nodes (a translation table, a search)
  if (lastText && out[out.length - 1] === lastText) lastText.data += String(c);
  else out.push((lastText = document.createTextNode(String(c))));
  return out;
}
let lastText: Text | null = null;

/**
 * A child that is a function or a signal: a place between two empty comments, filled again whenever a signal it
 * read changes. Returned as a fragment; once in the document the comments keep its place.
 */
function live(fn: (() => unknown) | { value: unknown }): DocumentFragment {
  const start = document.createComment(""), end = document.createComment(""), frag = document.createDocumentFragment();
  frag.append(start, end);
  let text: Text | null = null, stopInner: (() => void) | null = null;
  // what the last fill made (a live part inside, a component's effects) stops when it is replaced or the page left
  onCleanup(() => stopInner?.());
  effect(() => {
    const v = read(fn) as Child;
    // plain text that changes: the one text node is changed in place
    if ((typeof v === "string" || typeof v === "number") && text && text.previousSibling === start && text.nextSibling === end) {
      text.data = String(v);
      return;
    }
    const parent = start.parentNode!;
    while (start.nextSibling && start.nextSibling !== end) parent.removeChild(start.nextSibling);
    stopInner?.();
    let list: Node_[] = [];
    stopInner = scope(() => { list = nodes(v); });
    text = list.length === 1 && list[0].nodeType === 3 ? (list[0] as Text) : null;
    for (const n of list) parent.insertBefore(n, end);
  });
  return frag;
}

/** Several nodes with no element around them: <>...</>. */
export function Fragment(props: { children?: Child }): DocumentFragment {
  const f = document.createDocumentFragment();
  f.append(...nodes(props.children));
  return f;
}

/**
 * The HTML of nodes made with JSX, for code that still builds strings (a page not moved to JSX yet). Listeners
 * and live parts do not come along: use it for parts that only show something.
 */
export function toHtml(n: Node_): string {
  if (n instanceof Element) return n.outerHTML;
  const box = document.createElement("div");
  box.append(n.cloneNode(true));
  return box.innerHTML;
}

/** HTML you trust, as nodes: <Html html={col.cell(row)} />. The same as passing raw(html) as a child. */
export const Html = (props: { html: string }) => Fragment({ children: new Raw(props.html) });

type Props = Record<string, unknown> & { children?: Child; ref?: (el: Element) => void };

export function jsx(type: string | ((props: never) => Node_), props: Props): Node_ {
  // a component's body runs once: what it reads does not make the part around it redraw
  if (typeof type === "function") {
    const made = untrack(() => (type as (p: Props) => Node_)(props));
    const name = type.name || "a component";
    if (made instanceof Promise) throw oops(`<${name}> is async. A component runs once and cannot await: load the data in the page (await it before show()), then pass it in as a prop.`);
    if (made === undefined) throw oops(`<${name}> returned nothing. Return JSX, or null to show nothing.`);
    return made;
  }
  const el = document.createElement(type);
  // a <select>'s value names one of its options: set once they are in
  const late = type === "select" && "value" in props;
  for (const [k, v] of Object.entries(props)) {
    if (k === "children" || k === "ref" || (late && k === "value")) continue;
    if (k === "className" || k === "htmlFor") warn(`<${type} ${k}=...> is React's name. lean uses the HTML name: ${k === "className" ? "class" : "for"}.`);
    else if (/^on[a-z]/.test(k) && typeof v === "function") warn(`<${type} ${k}={...}> is set as an attribute, so nothing listens. Write it as on${k[2].toUpperCase()}${k.slice(3)} (onClick, onKeyDown, onInput ...).`);
    if (k.length > 2 && k.startsWith("on") && k[2] === k[2].toUpperCase() && typeof v === "function") {
      el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    } else if (isLive(v)) {
      effect(() => setAttr(el, k, read(v)));
    } else setAttr(el, k, v);
  }
  el.append(...nodes(props.children));
  if (type === "table" && [...el.children].some((c) => c.tagName === "TR")) warn("<tr> put straight into <table>. JSX does not add <tbody> the way HTML does, and code that looks for tbody tr (row keys, styles) will miss the rows: write <table><tbody><tr>...</tr></tbody></table>.");
  if (late) { const v = props.value; if (isLive(v)) effect(() => setAttr(el, "value", read(v))); else setAttr(el, "value", v); }
  props.ref?.(el);
  return el;
}
export const jsxs = jsx;
export const jsxDEV = jsx;

// ---------------------------------------------------------------- types

/** Event names of more than one word, written as React writes them: onKeyDown, onPointerMove. */
type Prefix = "key" | "mouse" | "pointer" | "touch" | "drag" | "focus" | "context" | "animation" | "transition" | "before" | "selection" | "composition";
type Camel<K extends string> = {
  [P in Prefix]: K extends `${P}${infer B}` ? (B extends "" ? never : `${Capitalize<P>}${Capitalize<B>}`) : never;
}[Prefix] extends infer R extends string ? ([R] extends [never] ? Capitalize<K> : R) : never;
type Events<E> = {
  [K in keyof GlobalEventHandlersEventMap as `on${Camel<K>}`]?: (e: GlobalEventHandlersEventMap[K] & { currentTarget: E }) => void;
};

/** The attributes any element takes, by their HTML names. Anything else is a type error, so a typo is caught. */
interface Attrs {
  id?: Live<AttrValue>; class?: Live<ClassValue>; style?: Live<string | Record<string, string | number | null | undefined>>;
  title?: Live<AttrValue>; hidden?: Live<boolean | undefined>; role?: Live<AttrValue>; tabindex?: Live<AttrValue>;
  lang?: Live<AttrValue>; dir?: Live<AttrValue>; translate?: Live<"yes" | "no" | undefined>; draggable?: Live<AttrValue>;
  contenteditable?: Live<AttrValue>; spellcheck?: Live<AttrValue>; inert?: Live<boolean | undefined>; popover?: Live<AttrValue>;
  // links, media, forms, tables
  href?: Live<AttrValue>; target?: Live<AttrValue>; rel?: Live<AttrValue>; download?: Live<AttrValue>;
  src?: Live<AttrValue>; alt?: Live<AttrValue>; referrerpolicy?: Live<AttrValue>; srcset?: Live<AttrValue>; sizes?: Live<AttrValue>; width?: Live<AttrValue>; height?: Live<AttrValue>; loading?: Live<"lazy" | "eager" | undefined>; decoding?: Live<AttrValue>;
  type?: Live<AttrValue>; name?: Live<AttrValue>; value?: Live<AttrValue>; checked?: Live<boolean | undefined>; selected?: Live<boolean | undefined>;
  disabled?: Live<boolean | undefined>; readonly?: Live<boolean | undefined>; required?: Live<boolean | undefined>; multiple?: Live<boolean | undefined>;
  placeholder?: Live<AttrValue>; autocomplete?: Live<AttrValue>; inputmode?: Live<AttrValue>; maxlength?: Live<AttrValue>; minlength?: Live<AttrValue>;
  min?: Live<AttrValue>; max?: Live<AttrValue>; step?: Live<AttrValue>; pattern?: Live<AttrValue>; for?: Live<AttrValue>; form?: Live<AttrValue>;
  action?: Live<AttrValue>; method?: Live<AttrValue>; rows?: Live<AttrValue>; cols?: Live<AttrValue>; open?: Live<boolean | undefined>;
  colspan?: Live<AttrValue>; rowspan?: Live<AttrValue>; scope?: Live<AttrValue>; datetime?: Live<AttrValue>; label?: Live<AttrValue>;
  [aria: `aria-${string}`]: Live<AttrValue>;
  [data: `data-${string}`]: Live<AttrValue>;
}

export declare namespace JSX {
  type Element = Node_;
  interface ElementChildrenAttribute { children: unknown }
  type IntrinsicElements = {
    [K in keyof HTMLElementTagNameMap]: Attrs & Events<HTMLElementTagNameMap[K]> & {
      children?: Child;
      ref?: (el: HTMLElementTagNameMap[K]) => void;
    };
  };
}
