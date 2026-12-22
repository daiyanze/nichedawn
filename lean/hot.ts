/**
 * While developing: a saved page or component is drawn again where it is, without loading the site anew. The address,
 * the shell, the data read so far, the scroll and what was typed stay; signals a page made start over, as its code runs again.
 *
 * Bun's dev server swaps the code (Bun.serve with development: { hmr: true }, see scripts/dev.ts) and the
 * generated routes file calls hot(). A change in something the shell uses too loads the page again. The built site has none of
 * this: the bundler drops the call, and this file with it.
 */
import { trace } from "./debug";
import type { RouteEntry } from "./feature";
import { running } from "./router";

type Routes = [string, RouteEntry][];
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const fields = () => [...document.querySelectorAll<Field>("input, textarea, select")];
const isBox = (f: Field): f is HTMLInputElement => f instanceof HTMLInputElement && /^(checkbox|radio)$/.test(f.type);

export async function hot(data: Record<string, unknown>, now: Routes) {
  (globalThis as { leanTrace?: unknown }).leanTrace = trace;
  const was = (data.routes ??= now) as Routes;
  if (was === now) return;
  // a page was added, renamed or removed
  if (was.map((r) => r[0]).join() !== now.map((r) => r[0]).join()) return location.reload();
  // the router holds on to the routes it was given: they get the new pages
  was.forEach((r, i) => Object.defineProperties(r[1], Object.getOwnPropertyDescriptors(now[i][1])));
  const typed = fields().map((f) => ({ like: f.outerHTML, value: f.value, checked: isBox(f) && f.checked, focus: f === document.activeElement }));
  await running.router?.refresh();
  fields().forEach((f, i) => {
    const t = typed[i];
    if (!t || t.like !== f.outerHTML) return;
    if (isBox(f) ? f.checked !== t.checked : f.type !== "file" && f.value !== t.value) {
      if (isBox(f)) f.checked = t.checked; else f.value = t.value;
      for (const type of ["input", "change"]) f.dispatchEvent(new Event(type, { bubbles: true }));
    }
    if (t.focus) f.focus({ preventScroll: true });
  });
}
