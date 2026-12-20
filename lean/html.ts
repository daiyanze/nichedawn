/**
 * Building HTML from strings, safely.
 *
 *   esc(value)            the value as text: & < > " ' are escaped
 *   html`<b>${name}</b>`  every value is escaped, unless it is raw(...) or another html`` result;
 *                         arrays are joined, and null, undefined and false are left out
 *   raw(markup)           markup you trust, passed through as it is
 */
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Markup that is already safe. Made by raw() and by html``. */
export class Raw {
  constructor(readonly value: string) {}
  toString() { return this.value; }
}
export const raw = (markup: string) => new Raw(markup);

const part = (v: unknown): string =>
  v instanceof Raw ? v.value : Array.isArray(v) ? v.map(part).join("") : v === null || v === undefined || v === false ? "" : esc(v);

export function html(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  let out = strings[0];
  values.forEach((v, i) => (out += part(v) + strings[i + 1]));
  return new Raw(out);
}
