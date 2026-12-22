/**
 * The same components as HTML, where there is no page: in a Worker, or while the site is built.
 *
 *   const body = renderToString(() => <TermPage data={data} />);
 *   return new Response(`<!doctype html><main id="app">${body}</main>${dataTag("data", data)}<script type="module" src="/app.js"></script>`, ...)
 *
 * In the browser, hydrate(app, () => <TermPage data={readData("data")} />) (render.ts) then takes that HTML over: the
 * elements stay and get their listeners and live parts. Give it the same data, or it cannot draw the same thing.
 *
 * Each component runs once, live parts are read once, and effects, onMount and refs do not run: there is nothing
 * on the screen. So a component drawn here must not touch document or window outside of those. It is one run from
 * start to end, with no waiting: load the data first.
 */
import { oops } from "./dev";
import { esc, Raw } from "./html";
import { bare, Catch, type Child, cls, type ClassValue, isEvent, isLive, LATE, type Props, read, styles } from "./jsx-runtime";
import { For, type ForProps } from "./list";
import { items, type Item, oneElement, Plan, planning, TEXT_ONLY } from "./plan";
import { holdEffects, Owner, signal, untrack } from "./reactive";

const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
const OPEN = "<!--[-->", CLOSE = "<!--]-->";

export function renderToString(fn: () => Child): string {
  const root = new Owner(null);
  try {
    return holdEffects(() => planning(() => root.run(() => untrack(() => write(items(fn())))), (n) => write(items(n))))[0];
  } finally { root.stop(); chosen = null; }
}

/** Data for the browser, as a tag to put in the page: readData(id) (render.ts) reads it. Safe with any text in it. */
export const dataTag = (id: string, data: unknown) =>
  `<script type="application/json" id="${esc(id)}">${JSON.stringify(data === undefined ? null : data).replace(/</g, "\\u003c")}</script>`;

/** The value of the <select> being written: its options are marked by it. */
let chosen: Set<string> | null = null;

const now = (v: unknown) => (isLive(v) ? read(v) : v);

function write(list: Item[]): string {
  let out = "";
  for (const x of list) {
    if (typeof x === "string") out += esc(x);
    else if (x instanceof Raw) out += OPEN + x.value + CLOSE;
    else if (x instanceof Plan) out += typeof x.type === "string" ? element(x.type, x.props) : x.type === (For as unknown) ? rows(x.props as unknown as ForProps<unknown>) : caught(x.props as never);
    else out += OPEN + write(items(read(x.live) as Child)) + CLOSE;
  }
  return out;
}

function rows({ each, children }: ForProps<unknown>) {
  let out = OPEN;
  (read(each) as unknown[]).forEach((x, i) => {
    const list = items(children(signal(x), signal(i)));
    out += oneElement(list) ? write(list) : OPEN + write(list) + CLOSE;
  });
  return out + CLOSE;
}

function caught(p: Parameters<typeof Catch>[0]) {
  // a part that failed here is drawn anew in the browser, where it may work: its mark says so
  try { return OPEN + write(items(p.children)) + CLOSE; } catch (e) { return "<!--[!-->" + write(items(p.fallback(e, () => {}))) + CLOSE; }
}

function element(type: string, props: Props): string {
  const tag = bare(type);
  if (!/^[a-zA-Z][\w.-]*$/.test(tag)) throw oops(`${JSON.stringify(type)} is not a tag name.`);
  let out = `<${tag}`, picks = chosen;
  for (const k in props) {
    if (k === "children" || k === "ref" || k === "indeterminate" || isEvent(k)) continue;
    const v = now(props[k]);
    if (k === "value" && tag === "select") { picks = new Set((Array.isArray(v) ? v : [v ?? ""]).map(String)); continue; }
    if (k === "value" && tag === "textarea") continue;
    out += attr(k, v, tag);
  }
  let body: string | null = null;
  if (tag === "option" && chosen && !("selected" in props)) {
    // an option without a value stands for its text
    const v = "value" in props ? now(props.value) : text(props.children).trim().replace(/\s+/g, " ");
    if (chosen.has(String(v ?? ""))) out += ' selected=""';
  }
  if (VOID.test(tag) && tag === type) return out + ">";
  if (TEXT_ONLY.test(tag) && tag === type) {
    const t = tag === "textarea" && "value" in props ? String(now(props.value) ?? "") : text(props.children);
    // the parser drops a first line break in a textarea; code may not end its own tag
    body = tag === "textarea" ? (t[0] === "\n" ? "\n" : "") + esc(t) : tag === "title" ? esc(t) : t.replace(/<(?=\/|!--)/g, tag === "script" ? "\\u003c" : "\\3c ");
  } else {
    const was = chosen;
    chosen = picks;
    try {
      const list = items(props.children);
      body = list.length === 1 && list[0] instanceof Raw ? list[0].value : (tag === "pre" && typeof list[0] === "string" && list[0][0] === "\n" ? "\n" : "") + write(list);
    } finally { chosen = was; }
  }
  return `${out}>${body}</${tag}>`;
}

/** The text of children that can only be text. */
function text(c: Child): string {
  return items(c).map((x) => (typeof x === "string" ? x : x instanceof Raw ? x.value : x instanceof Plan ? text(x.props.children) : text(read(x.live) as Child))).join("");
}

function attr(k: string, v: unknown, tag: string): string {
  if (!/^[^\s"'<>/=\p{Cc}]+$/u.test(k)) throw oops(`${JSON.stringify(k)} is not an attribute name.`);
  if (k === "class") { const c = cls(v as ClassValue); return c ? ` class="${esc(c)}"` : ""; }
  if (k === "style" && v && typeof v === "object") { const s = styles(v).map(([n, x]) => `${n}: ${x}`).join("; "); return s ? ` style="${esc(s)}"` : ""; }
  if (LATE.has(k) && k !== "value") return v ? ` ${k}=""` : "";
  if (typeof v === "boolean" && k.startsWith("aria-")) return ` ${k}="${v}"`;
  if (v === null || v === undefined || v === false || typeof v === "function") return "";
  // an object for a custom element is set as a property, in the browser
  if (typeof v === "object" && tag.includes("-")) return "";
  return ` ${k}="${v === true ? "" : esc(v)}"`;
}
