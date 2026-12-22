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
 * A list drawn that way is made again as a whole. A list whose rows change, move, or hold a field someone types
 * in is a <For>, which touches only the rows that changed (list.ts). <Catch> keeps an error to its own part.
 *
 * Inside a page those effects stop when the page is left, like every effect a page makes.
 *
 * Set up once per project, in tsconfig.json: "jsx": "react-jsx", "jsxImportSource": "lean", and
 * "paths": { "lean/jsx-runtime": ["<path to lean>/jsx-runtime.ts"], "lean/jsx-dev-runtime": [same] }.
 * Bun reads the same settings when it bundles.
 *
 * SVG: the tags that exist only there (svg, path, g, circle ...) are made as SVG by their name. The few names HTML
 * has too are written with a prefix inside a drawing: <svg:a>, <svg:title>, <svg:style>. MathML: <math:mi>.
 * SVG drawn as a string (a chart) can stay a string: pass it as raw().
 *
 * The same components also write HTML on a server and take that HTML over in the browser: server.ts, hydrate.ts.
 */
import { oops, peekAt, warn } from "./dev";
import { Raw } from "./html";
import { currentOwner, fx, Owner, Source, untrack } from "./reactive";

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

/** Is v something that changes: a function or a signal? */
export const isLive = (v: unknown): v is (() => unknown) | { value: unknown; peek(): unknown } =>
  typeof v === "function" || v instanceof Source;
export const read = (v: unknown) => (typeof v === "function" ? (v as () => unknown)() : (v as { value: unknown }).value);
/** onClick, onKeyDown: "on" and a capital. */
export const isEvent = (k: string) => k.length > 2 && k[0] === "o" && k[1] === "n" && k[2] >= "A" && k[2] <= "Z";
export const listenTo = (el: Element, k: string, fn: unknown) => {
  if (typeof fn !== "function") return;
  const capture = k.endsWith("Capture") && !k.endsWith("PointerCapture");
  el.addEventListener((capture ? k.slice(2, -7) : k.slice(2)).toLowerCase(), fn as EventListener, capture);
};

const UNITLESS = /^(opacity|z-index|flex|flex-grow|flex-shrink|order|line-height|font-weight|zoom|scale)$/;
/** Where value is what was typed, a property; elsewhere (an <option>) it is the attribute. */
const FIELD = /^(INPUT|TEXTAREA|SELECT)$/;
/** Set last, when the options are in and min, max, step and type are known: they change what a value may be. */
export const LATE = new Set(["value", "checked", "selected", "indeterminate"]);

/** A style object as [name, value] pairs. A bare number is pixels, as in React, except where CSS takes a plain number. */
export function styles(v: object): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, x] of Object.entries(v)) {
    if (x === null || x === undefined || x === false) continue;
    const name = k.startsWith("--") ? k : k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
    out.push([name, typeof x === "number" && x && !name.startsWith("--") && !UNITLESS.test(name) ? `${x}px` : String(x)]);
  }
  return out;
}
/** aria-pressed={false} says "false": leaving it out would say something else. */
const says = (name: string, v: unknown) => typeof v === "boolean" && name.startsWith("aria-");

export function setAttr(el: Element, name: string, v: unknown) {
  if (name === "class") {
    const c = cls(v as ClassValue);
    if (c) el.setAttribute("class", c); else el.removeAttribute("class");
  } else if (name === "style" && v && typeof v === "object") {
    el.removeAttribute("style");
    for (const [k, x] of styles(v)) (el as HTMLElement).style.setProperty(k, x);
  } else if (LATE.has(name) && name in el && (name !== "value" || FIELD.test(el.tagName))) {
    if (name === "value" && Array.isArray(v) && el.tagName === "SELECT") {
      const on = new Set(v.map(String));
      for (const o of (el as HTMLSelectElement).options) o.selected = on.has(o.value);
      return;
    }
    const now = (el as unknown as Record<string, unknown>)[name], next = name === "value" ? String(v ?? "") : Boolean(v);
    // setting the same value again would move the caret of a field being typed in
    if (now !== next) (el as unknown as Record<string, unknown>)[name] = next;
  } else if (says(name, v)) el.setAttribute(name, String(v));
  // an object for a custom element is a property of it, not the text [object Object]
  else if (v && typeof v === "object" && el.tagName.includes("-")) (el as unknown as Record<string, unknown>)[name] = v;
  else if (v === true) el.setAttribute(name, "");
  else if (v === false || v === null || v === undefined) el.removeAttribute(name);
  else el.setAttribute(name, String(v));
}

/** The error for a child that cannot be shown. */
export const noChild = (c: unknown) => oops(c instanceof Promise
  ? "a Promise was given as a child. JSX draws now and cannot wait: await the data first, or keep it in a signal and give a function, {() => rows.value.map(...)}."
  : `${peekAt(c)} is not something JSX can show. Give text, a number, a node or a list of them: a field of it ({x.name}) or a component (<Row row={x} />).`);

/** The nodes of a child, flattened, with live parts given their own place. */
export function nodes(c: Child, out: Node_[] = []): Node_[] {
  if (c === null || c === undefined || c === false || c === true) return out;
  if (Array.isArray(c)) { for (const x of c) nodes(x, out); return out; }
  if (c instanceof Raw) {
    const t = document.createElement("template");
    t.innerHTML = c.value;
    out.push(...t.content.childNodes);
    return out;
  }
  if (isLive(c)) { out.push(...live(c)); return out; }
  if (typeof c === "object") {
    if (typeof (c as { nodeType?: unknown }).nodeType !== "number") throw noChild(c);
    // a fragment's nodes one by one: the fragment itself is empty once it is put somewhere
    if ((c as Node_).nodeType === 11) out.push(...(c as Node_).childNodes); else out.push(c as Node_);
    return out;
  }
  // text next to text is one text node, as in HTML: `{n} users` reads as "3 users", whole, to code that reads
  // the page by its text nodes (a translation table, a search)
  if (lastText && out[out.length - 1] === lastText) lastText.data += String(c);
  else out.push((lastText = document.createTextNode(String(c))));
  return out;
}
let lastText: Text | null = null;

/** The nodes from a up to, not including, end are taken out. */
export function clear(a: Node_ | null, end: Node_ | null) {
  while (a && a !== end) { const next: Node_ | null = a.nextSibling; a.parentNode!.removeChild(a); a = next; }
}
const again = new WeakMap<Element, () => void>();
/** The options of a <select> were drawn again: its value picks among the new ones. */
export function refilled(parent: Node_ | null) {
  const p = parent as Element | null;
  const sel = p?.tagName === "OPTGROUP" ? p.parentElement : p;
  if (sel?.tagName === "SELECT") again.get(sel)?.();
}

/**
 * A child that is a function or a signal: a place that is filled again whenever a signal it read changes. Its first
 * node is a text, which is all there is while it shows text (changed in place); anything else goes between that
 * text, then empty, and an empty comment. What a fill made (effects, live parts inside) stops at the next one.
 * have: the text and the end mark already in the page, and what fills them the first time (hydrate.ts).
 */
export function live(fn: (() => unknown) | { value: unknown }, have?: { text: Text; end: Node_ | null; fill(v: Child): void }): Node_[] {
  const text = have?.text ?? document.createTextNode("");
  let end = have?.end ?? null, first: Node_[] | null = have ? null : [text], shown: Child, taking = !!have;
  fx(() => {
    const v = read(fn) as Child;
    if (taking) { taking = false; shown = v; have!.fill(v); return; }
    // the very same node again: it stays, with the focus and scroll it has
    if (v === shown && v instanceof Node && v.parentNode && v.nodeType === 1) return;
    shown = v;
    const isText = typeof v === "string" || typeof v === "number";
    if (first && isText) { text.data = String(v); return; }
    const list = isText ? [] : untrack(() => nodes(v));
    if (end) clear(text.nextSibling, end);
    const t = isText ? String(v) : "";
    if (text.data !== t) text.data = t;
    if (!list.length) { if (end) refilled(end.parentNode); return; }
    if (first) { first.push(...list, (end = document.createComment(""))); return; }
    const parent = text.parentNode!;
    if (!end) parent.insertBefore((end = document.createComment("")), text.nextSibling);
    for (const n of list) parent.insertBefore(n, end);
    refilled(parent);
  });
  const out = first ?? [];
  first = null;
  return out;
}

/** Several nodes with no element around them: <>...</>. */
export function Fragment(props: { children?: Child }): Node_ {
  if (plan.make) return plan.make(Fragment, props);
  const f = document.createDocumentFragment();
  f.append(...nodes(props.children));
  return f;
}

/**
 * The HTML of nodes made with JSX, for code that still builds strings (a page not moved to JSX yet). Listeners
 * and live parts do not come along: use it for parts that only show something.
 */
export function toHtml(n: Node_): string {
  if (plan.html) return plan.html(n);
  if (n instanceof Element) return n.outerHTML;
  const box = document.createElement("div");
  box.append(n.cloneNode(true));
  return box.innerHTML;
}

/** HTML you trust, as nodes: <Html html={col.cell(row)} />. The same as passing raw(html) as a child. */
export const Html = (props: { html: string }) => Fragment({ children: new Raw(props.html) });

/**
 * Keeps an error to its own part of the page:
 *
 *   <Catch fallback={(e, retry) => <p>No chart. <button onClick={retry}>Try again</button></p>}>
 *     {() => <Chart rows={rows} />}
 *   </Catch>
 *
 * The child is a function, so that it runs inside. Caught: errors while it is drawn and, later on, in the effects
 * and live parts made in it. Not caught, as in React: event handlers, and what happens after an await.
 */
export function Catch(props: { fallback: (e: unknown, retry: () => void) => Child; children: () => Child }): Node_ {
  if (typeof props.children !== "function") throw oops("<Catch> needs a function as its child, <Catch ...>{() => <Chart />}</Catch>: without it the part is drawn before <Catch> can catch anything.");
  if (plan.make) return plan.make(Catch, props);
  const f = document.createDocumentFragment();
  f.append(...caught(props));
  return f;
}
/** What <Catch> draws. have: its place in the page already, and what fills it the first time (hydrate.ts). */
export function caught(p: { fallback: (e: unknown, retry: () => void) => Child; children: () => Child }, have?: { start: Node_; end: Node_; fill(v: Child): void }): Node_[] {
  const start = have?.start ?? document.createTextNode(""), end = have?.end ?? document.createTextNode("");
  const up = currentOwner();
  let inner: Owner | null = null, taking = !!have;
  up?.add(() => inner?.stop());
  const draw = (): Node_[] => {
    const at = (inner = new Owner(up));
    // an effect in it fails later on: the whole part gives way to the fallback
    at.fails = (e) => { if (at === inner) put(() => instead(e)); };
    try {
      if (taking) { taking = false; at.run(() => have!.fill(p.children)); return []; }
      return at.run(() => untrack(() => nodes(p.children)));
    } catch (e) {
      if (have && e instanceof Unlike) throw e;
      return instead(e);
    }
  };
  const instead = (e: unknown) => {
    inner?.stop();
    const at = (inner = new Owner(up));
    return drawing(() => at.run(() => untrack(() => nodes(p.fallback(e, () => { if (at === inner) { at.stop(); put(draw); } })))));
  };
  const put = (make: () => Node_[]) => {
    const list = make();
    clear(start.nextSibling, end);
    for (const n of list) end.parentNode!.insertBefore(n, end);
  };
  const list = draw();
  if (have) { if (list.length) put(() => list); return []; }
  return [start, ...list, end];
}
/** The server's HTML is not what the components draw (hydrate.ts). */
export class Unlike extends Error {}

export type Props = Record<string, unknown> & { children?: Child; ref?: (el: Element) => void };
type Comp = (props: never) => Node_;

/**
 * Set while server HTML is written or taken over: JSX then gives a plan of the element (its tag and props), which
 * server.ts writes out as a string and hydrate.ts holds against the element already in the page.
 */
export const plan: {
  make: ((type: string | Comp, props: object) => Node_) | null;
  /** toHtml() of a plan. */
  html: ((n: Node_) => string) | null;
  /** Fields the reader changed before the page was taken over: what was typed stays. */
  touched: Set<Element> | null;
  /** Set by renderToStream: the place of a <Wait>, filled when its promise has its value. */
  wait: ((p: Promise<unknown>, draw: (v: unknown) => Child, fallback: Child) => Raw) | null;
} = { make: null, html: null, touched: null, wait: null };

/** Run fn with JSX making elements, also in the middle of taking a page over. */
export function drawing<T>(fn: () => T): T {
  const make = plan.make;
  plan.make = null;
  try { return fn(); } finally { plan.make = make; }
}

const SVG = "http://www.w3.org/2000/svg", MATH = "http://www.w3.org/1998/Math/MathML";
const SVG_TAG = /^(svg|g|path|circle|ellipse|line|poly(line|gon)|rect|text(Path)?|tspan|defs|use|symbol|image|marker|mask|pattern|clipPath|(linear|radial)Gradient|stop|filter|fe[A-Z]\w*|animate(Motion|Transform)?|mpath|set|switch|view|desc|metadata|foreignObject)$/;
const spaces = new Map<string, string | null>();
/** The namespace of a tag, null for HTML. */
function space(type: string) {
  let ns = spaces.get(type);
  if (ns === undefined) spaces.set(type, (ns = type.startsWith("svg:") || SVG_TAG.test(type) ? SVG : type === "math" || type.startsWith("math:") ? MATH : null));
  return ns;
}
export const bare = (type: string) => (type.startsWith("svg:") ? type.slice(4) : type.startsWith("math:") ? type.slice(5) : type);

/** Run a component and see that it gave back something to show. */
export function call(type: Comp, props: object): Node_ {
  // a component's body runs once: what it reads does not make the part around it redraw
  const made = untrack(() => (type as unknown as (p: object) => Node_)(props));
  const name = type.name || "a component";
  if (made instanceof Promise) throw oops(`<${name}> is async. A component runs once and cannot await: load the data in the page (await it before show()), then pass it in as a prop.`);
  if (made === undefined) throw oops(`<${name}> returned nothing. Return JSX, or null to show nothing.`);
  return made;
}

/** Listeners, live attributes, value and ref: what an element needs beyond its HTML. fresh: it was just made, so the fixed attributes too. */
export function dress(el: Element, type: string, props: Props, fresh: boolean, children: () => void) {
  let late: string[] | null = null;
  for (const k in props) {
    if (k === "children" || k === "ref") continue;
    if (LATE.has(k)) { (late ??= []).push(k); continue; }
    const v = props[k];
    if (isEvent(k)) { listenTo(el, k, v); continue; }
    if (k === "className" || k === "htmlFor") warn(`<${type} ${k}=...> is React's name. lean uses the HTML name: ${k === "className" ? "class" : "for"}.`);
    if (typeof v === "string") { if (fresh && (v || k !== "class")) el.setAttribute(k, v); }
    else if (isLive(v)) {
      if (k[0] === "o" && k[1] === "n" && k.length > 2) warn(`<${type} ${k}={...}> is set as an attribute, so nothing listens. Write it as on${k[2].toUpperCase()}${k.slice(3)} (onClick, onKeyDown, onInput ...).`);
      fx(() => setAttr(el, k, read(v)));
    } else if (fresh || (v && typeof v === "object" && type.includes("-"))) setAttr(el, k, v);
  }
  children();
  if (late) for (const k of late) {
    const v = props[k];
    let typed = plan.touched?.has(el);
    if (isLive(v)) fx(() => { const x = read(v); if (typed) typed = false; else setAttr(el, k, x); });
    else if (fresh || (el.tagName === "SELECT" && !typed)) setAttr(el, k, v);
    if (k === "value" && el.tagName === "SELECT") again.set(el, () => setAttr(el, k, isLive(v) ? untrack(() => read(v)) : v));
  }
  props.ref?.(el);
}

export function jsx(type: string | Comp, props: Props, key?: unknown): Node_ {
  // the compiler hands key over apart from the other props: a component (<For>) gets it back among them
  if (typeof type === "function") return call(type, key === undefined ? props : { ...props, key });
  if (key !== undefined) warn(`<${type} key={...}> does nothing: a .map() is drawn again as a whole. To keep rows, write <For each={rows} key={(r) => r.id}>{(r) => <${type}>...</${type}>}</For>.`);
  if (plan.make) return plan.make(type, props);
  const ns = space(type), el = ns ? document.createElementNS(ns, bare(type)) : document.createElement(type);
  dress(el, type, props, true, () => {
    const c = props.children;
    if (c === undefined || c === null) return;
    if (typeof c === "string" || typeof c === "number") el.textContent = String(c);
    else if (Array.isArray(c)) { const list = nodes(c); for (let i = 0; i < list.length; i++) el.appendChild(list[i]); }
    // one element inside: the commonest case, put in as it is
    else if (c instanceof Element) el.appendChild(c);
    else for (const n of nodes(c)) el.appendChild(n);
  });
  if (type === "table" && [...el.children].some((c) => c.tagName === "TR")) warn("<tr> put straight into <table>. JSX does not add <tbody> the way HTML does, and code that looks for tbody tr (row keys, styles) will miss the rows: write <table><tbody><tr>...</tr></tbody></table>.");
  if (ns === SVG && type !== "foreignObject") for (const c of el.children) if (c.namespaceURI !== SVG) {
    const t = c.localName;
    warn(`<${t}> inside <${type}> is the HTML element, which a drawing does not show. Write <svg:${t}>.`);
  }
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
  [K in keyof GlobalEventHandlersEventMap as `on${Camel<K>}` | `on${Camel<K>}Capture`]?: (e: GlobalEventHandlersEventMap[K] & { currentTarget: E }) => void;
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
  type?: Live<AttrValue>; name?: Live<AttrValue>; value?: Live<AttrValue | readonly string[]>; indeterminate?: Live<boolean | undefined>; checked?: Live<boolean | undefined>; selected?: Live<boolean | undefined>;
  disabled?: Live<boolean | undefined>; readonly?: Live<boolean | undefined>; required?: Live<boolean | undefined>; multiple?: Live<boolean | undefined>;
  placeholder?: Live<AttrValue>; autocomplete?: Live<AttrValue>; inputmode?: Live<AttrValue>; maxlength?: Live<AttrValue>; minlength?: Live<AttrValue>;
  min?: Live<AttrValue>; max?: Live<AttrValue>; step?: Live<AttrValue>; pattern?: Live<AttrValue>; for?: Live<AttrValue>; form?: Live<AttrValue>;
  action?: Live<AttrValue>; accept?: Live<AttrValue>; list?: Live<AttrValue>; autofocus?: Live<boolean | undefined>; enterkeyhint?: Live<AttrValue>; formaction?: Live<AttrValue>; novalidate?: Live<boolean | undefined>;
  srcdoc?: Live<AttrValue>; allow?: Live<AttrValue>; sandbox?: Live<AttrValue>; controls?: Live<boolean | undefined>; autoplay?: Live<boolean | undefined>; muted?: Live<boolean | undefined>; loop?: Live<boolean | undefined>; poster?: Live<AttrValue>; fetchpriority?: Live<AttrValue>; method?: Live<AttrValue>; rows?: Live<AttrValue>; cols?: Live<AttrValue>; open?: Live<boolean | undefined>;
  colspan?: Live<AttrValue>; rowspan?: Live<AttrValue>; scope?: Live<AttrValue>; datetime?: Live<AttrValue>; label?: Live<AttrValue>;
  [aria: `aria-${string}`]: Live<AttrValue>;
  [data: `data-${string}`]: Live<AttrValue>;
}

type SvgNames = "viewBox" | "d" | "cx" | "cy" | "r" | "rx" | "ry" | "x" | "y" | "x1" | "y1" | "x2" | "y2" | "dx" | "dy" | "points" | "transform" | "offset"
  | "fill" | "fill-opacity" | "fill-rule" | "clip-rule" | "clip-path" | "mask" | "filter" | "opacity" | "color" | "cursor" | "display" | "visibility" | "pointer-events"
  | "stroke" | "stroke-width" | "stroke-opacity" | "stroke-linecap" | "stroke-linejoin" | "stroke-miterlimit" | "stroke-dasharray" | "stroke-dashoffset" | "vector-effect" | "paint-order" | "shape-rendering"
  | "text-anchor" | "dominant-baseline" | "alignment-baseline" | "font-size" | "font-weight" | "font-family" | "letter-spacing" | "textLength" | "startOffset" | "rotate"
  | "stop-color" | "stop-opacity" | "flood-color" | "flood-opacity" | "gradientUnits" | "gradientTransform" | "spreadMethod" | "fx" | "fy" | "patternUnits" | "patternTransform" | "preserveAspectRatio" | "xmlns"
  | "marker-start" | "marker-mid" | "marker-end" | "refX" | "refY" | "markerWidth" | "markerHeight" | "markerUnits" | "orient" | "pathLength" | "clipPathUnits" | "maskUnits" | "filterUnits"
  | "in" | "in2" | "result" | "stdDeviation" | "values" | "operator" | "attributeName" | "from" | "to" | "dur" | "begin" | "repeatCount" | "keyTimes" | "keySplines" | "calcMode" | "additive";
type SvgAttrs = Attrs & { [K in SvgNames]?: Live<AttrValue> };
type SvgTags = Omit<SVGElementTagNameMap, "a" | "title" | "style" | "script">;

export declare namespace JSX {
  type Element = Node_;
  interface ElementChildrenAttribute { children: unknown }
  type IntrinsicElements = {
    [K in keyof HTMLElementTagNameMap]: Attrs & Events<HTMLElementTagNameMap[K]> & {
      children?: Child;
      ref?: (el: HTMLElementTagNameMap[K]) => void;
    };
  } & {
    [K in keyof SvgTags]: SvgAttrs & Events<SvgTags[K]> & { children?: Child; ref?: (el: SvgTags[K]) => void };
  } & {
    [K in keyof SVGElementTagNameMap as `svg:${K}`]: SvgAttrs & Events<SVGElementTagNameMap[K]> & { children?: Child; ref?: (el: SVGElementTagNameMap[K]) => void };
  } & {
    [K in keyof MathMLElementTagNameMap as K extends "math" ? K : `math:${K}`]: Attrs & Events<MathMLElementTagNameMap[K]> & { children?: Child; ref?: (el: MathMLElementTagNameMap[K]) => void };
  } & {
    /** A custom element: any attribute, and objects are set as properties. */
    [tag: `${string}-${string}`]: Attrs & Events<HTMLElement> & { children?: Child; ref?: (el: HTMLElement) => void } & Record<string, unknown>;
  };
}
