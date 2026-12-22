/**
 * Forms, using what the browser already has: the form's own fields, its validation attributes
 * (required, min, pattern, type=email ...) and FormData.
 *
 *   readForm(form)                 { name: "x", tags: ["a", "b"], agree: true }
 *   fillForm(form, values)         the reverse
 *   checkForm(form, rules)         runs the browser's checks and your rules, shows each message under its field
 *   handleSubmit(form, fn, rules)  checks, then runs fn(values); the submit button is disabled while it runs
 *   syncQuery(form)                the fields live in the address bar: a reload or a shared link keeps them
 *
 * Messages go into an element with data-error-for="<field name>" if there is one, else into a
 * <small class="lean-error"> added after the field. The field gets aria-invalid and aria-describedby.
 */
import { el } from "./ui/dom";
import { setQuery } from "./url";

export type Values = Record<string, string | string[] | boolean>;
/** A rule returns the message to show, or nothing when the value is fine. It sees every value, for rules across fields. */
export type Rules = Record<string, (value: Values[string] | undefined, all: Values) => string | null | undefined | false>;

const fields = (form: HTMLFormElement) =>
  [...form.elements].filter((el): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
    (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) && !!el.name && !el.disabled);

const isList = (form: HTMLFormElement, name: string) => {
  const same = fields(form).filter((f) => f.name === name);
  return same.length > 1 && !same.every((f) => f instanceof HTMLInputElement && f.type === "radio") || same.some((f) => f instanceof HTMLSelectElement && f.multiple);
};

/** Every named field: a lone checkbox is a boolean, several fields of one name (or a multiple select) a list. */
export function readForm(form: HTMLFormElement): Values {
  const out: Values = {};
  for (const f of fields(form)) {
    if (f instanceof HTMLInputElement && (f.type === "submit" || f.type === "button" || f.type === "file")) continue;
    if (isList(form, f.name)) {
      const list = (out[f.name] as string[] | undefined) ?? [];
      if (f instanceof HTMLSelectElement) list.push(...[...f.selectedOptions].map((o) => o.value));
      else if (!(f instanceof HTMLInputElement && (f.type === "checkbox" || f.type === "radio")) || f.checked) list.push(f.value);
      out[f.name] = list;
    } else if (f instanceof HTMLInputElement && f.type === "checkbox") out[f.name] = f.checked;
    else if (f instanceof HTMLInputElement && f.type === "radio") { if (f.checked) out[f.name] = f.value; else out[f.name] ??= ""; }
    else out[f.name] = f.value;
  }
  return out;
}

export function fillForm(form: HTMLFormElement, values: Partial<Values>) {
  for (const f of fields(form)) {
    if (!(f.name in values)) continue;
    const v = values[f.name];
    if (f instanceof HTMLSelectElement && f.multiple) [...f.options].forEach((o) => (o.selected = Array.isArray(v) && v.includes(o.value)));
    else if (f instanceof HTMLInputElement && (f.type === "checkbox" || f.type === "radio"))
      f.checked = Array.isArray(v) ? v.includes(f.value) : typeof v === "boolean" ? v
        : String(v) === f.value || (f.type === "checkbox" && /^(1|true|on)$/.test(String(v)));
    else f.value = Array.isArray(v) ? v[0] ?? "" : String(v ?? "");
  }
}

/** Where a field's message goes: its data-error-for element, else a <small class="lean-error"> after it (made when make). */
function messageBox(form: HTMLFormElement, name: string, make: boolean) {
  const n = CSS.escape(name), last = [...form.querySelectorAll(`[name="${n}"]`)].pop()!;
  let box = form.querySelector<HTMLElement>(`[data-error-for="${n}"]`) ?? (last.nextElementSibling?.matches("small.lean-error") ? last.nextElementSibling as HTMLElement : null);
  if (!box && make) last.after((box = el("small", { class: "lean-error" })));
  if (box) box.id ||= `err-${name}-${Math.random().toString(36).slice(2, 7)}`;
  return box;
}

/**
 * The browser's own checks plus rules. Shows the first message of each field, clears the ones now fine,
 * focuses the first bad field, and returns true when everything passed.
 */
export function checkForm(form: HTMLFormElement, rules: Rules = {}, opts: { focus?: boolean } = {}): boolean {
  const all = readForm(form);
  let first: HTMLElement | null = null;
  const seen = new Set<string>();
  for (const f of fields(form)) {
    if (seen.has(f.name)) continue;
    seen.add(f.name);
    f.setCustomValidity("");
    const custom = f.validity.valid ? rules[f.name]?.(all[f.name], all) : null;
    if (custom) f.setCustomValidity(custom);
    const bad = !f.validity.valid, box = messageBox(form, f.name, bad);
    if (box) box.textContent = bad ? f.validationMessage : "";
    if (bad) f.setAttribute("aria-invalid", "true"); else f.removeAttribute("aria-invalid");
    if (bad) f.setAttribute("aria-describedby", box!.id);
    if (bad) first ??= f;
  }
  if (opts.focus !== false) first?.focus();
  return !first;
}

/**
 * Submit: stops the page from reloading, checks the form (fields are checked again as they change once a
 * check failed), and runs fn with the values. The submit buttons are disabled while fn runs.
 */
export function handleSubmit(form: HTMLFormElement, fn: (values: Values) => unknown | Promise<unknown>, rules: Rules = {}) {
  form.noValidate = true;
  let checked = false;
  form.addEventListener("input", () => { if (checked) checkForm(form, rules, { focus: false }); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    checked = true;
    if (!checkForm(form, rules)) return;
    const buttons = [...form.querySelectorAll<HTMLButtonElement>("button:not([type=button]), input[type=submit]")];
    buttons.forEach((b) => (b.disabled = true));
    form.setAttribute("aria-busy", "true");
    try { await fn(readForm(form)); } finally {
      buttons.forEach((b) => (b.disabled = false));
      form.removeAttribute("aria-busy");
    }
  });
}

/** Values as an address query: lists repeat their key, false and "" are left out. */
export function toQuery(values: Values): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) {
    if (Array.isArray(v)) v.forEach((x) => p.append(k, x));
    else if (v === true) p.set(k, "1");
    else if (v) p.set(k, v);
  }
  return p.toString();
}
/** The reverse of toQuery, for the names given (a name in lists comes back as a list). */
export function fromQuery(search: string, lists: string[] = []): Values {
  const p = new URLSearchParams(search), out: Values = {};
  for (const k of new Set(p.keys())) out[k] = lists.includes(k) ? p.getAll(k) : p.get(k)!;
  return out;
}

/**
 * The form's fields live in the address bar: filled from it now, written to it (replaceState, so Back is not
 * flooded) on every change. onChange runs after each write, with the values: redraw the results there.
 */
export function syncQuery(form: HTMLFormElement, onChange?: (values: Values) => void) {
  const lists = fields(form).map((f) => f.name).filter((n) => isList(form, n));
  const fromUrl = fromQuery(location.search, lists);
  // a checkbox absent from the address is unchecked
  for (const f of fields(form)) if (f instanceof HTMLInputElement && f.type === "checkbox" && !lists.includes(f.name) && !(f.name in fromUrl) && location.search) fromUrl[f.name] = false;
  fillForm(form, fromUrl);
  const write = () => {
    const values = readForm(form);
    setQuery(new URLSearchParams(toQuery(values)));
    onChange?.(values);
  };
  form.addEventListener("input", write);
  form.addEventListener("change", write);
  onChange?.(readForm(form));
  return () => { form.removeEventListener("input", write); form.removeEventListener("change", write); };
}
