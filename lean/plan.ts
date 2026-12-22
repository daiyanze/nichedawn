/** What server.ts and render.ts share: JSX as a plan (tag and props) instead of elements, and its children in order. */
import { type Child, Fragment, isLive, noChild, type Node_, plan, type Props } from "./jsx-runtime";
import { Raw } from "./html";

export class Plan {
  constructor(readonly type: string | ((p: never) => Node_), readonly props: Props) {}
}
/** A child in place: text (text next to text is one), an element, <For> or <Catch>, trusted HTML, a live part. */
export type Item = string | Plan | Raw | { live: (() => unknown) | { value: unknown } };

export function items(c: Child, out: Item[] = []): Item[] {
  if (c === null || c === undefined || c === false || c === true || c === "") return out;
  if (Array.isArray(c)) { for (const x of c) items(x, out); return out; }
  if ((c as unknown) instanceof Plan) {
    const p = c as unknown as Plan;
    if (p.type === Fragment) items(p.props.children, out); else out.push(p);
  } else if (c instanceof Raw) out.push(c);
  else if (isLive(c)) out.push({ live: c });
  else if (typeof c === "object") throw noChild(c);
  else if (typeof out[out.length - 1] === "string") out[out.length - 1] += String(c);
  else out.push(String(c));
  return out;
}

/** Tags whose content is text and nothing else: no comment can mark a place in them. */
export const TEXT_ONLY = /^(title|textarea|style|script)$/;
/** Is it the one element a <For> row can be told by? */
export const oneElement = (list: Item[]) => list.length === 1 && list[0] instanceof Plan && typeof list[0].type === "string";

/** Run fn with JSX giving plans. */
export function planning<T>(fn: () => T, html: ((n: Node_) => string) | null = null): T {
  const was = { ...plan };
  plan.make = (type, props) => new Plan(type, props as Props) as unknown as Node_;
  plan.html = html;
  try { return fn(); } finally { Object.assign(plan, was); }
}
