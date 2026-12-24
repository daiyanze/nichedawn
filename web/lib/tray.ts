/** The extensions somebody ticked to compare, on whatever page: kept for this tab until they are compared or cleared. */
import { COMPARE_MAX } from "../../src/compare";
import { signal } from "../../lean";

export interface Ticked { id: string; name: string }
const KEY = "compare";

function read(): Ticked[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is Ticked => /^[a-p]{32}$/.test(x?.id) && typeof x.name === "string").slice(0, COMPARE_MAX) : [];
  } catch {
    return [];
  }
}

export const tray = signal<Ticked[]>(read());
/** `keep`: false for the ones side by side already, so that they do not come back on a page loaded afresh. */
export function setTray(list: Ticked[], keep = true) {
  tray.value = list;
  try { if (keep && list.length) sessionStorage.setItem(KEY, JSON.stringify(list)); else sessionStorage.removeItem(KEY); } catch { /* kept for this page only */ }
}
export const isTicked = (id: string) => tray.value.some((x) => x.id === id);
/** Ticks or unticks one; false when there is no room for it. */
export function tick(x: Ticked, on: boolean): boolean {
  const rest = tray.peek().filter((y) => y.id !== x.id);
  if (on && rest.length >= COMPARE_MAX) return false;
  setTray(on ? [...rest, { id: x.id, name: x.name }] : rest);
  return true;
}
export const compareHref = (ids: string[]) => `/compare?ids=${ids.join(",")}`;
/** The ids on the compare page while it is open: the bar has nothing to offer for these. */
export const compared = signal<string[]>([]);
