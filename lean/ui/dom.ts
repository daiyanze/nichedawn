/** Small pieces several parts share. */

/** The index a list key moves to among n items (wrapping), or null for any other key. */
export function stepKey(key: string, at: number, n: number): number | null {
  const to = key === "ArrowDown" ? at + 1 : key === "ArrowUp" ? at - 1 : key === "Home" ? 0 : key === "End" ? n - 1 : null;
  return to === null || !n ? null : (to + n) % n;
}

/** The one element with this id, made at the foot of the page the first time it is asked for. */
export function single(id: string, role: string) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    el.setAttribute("role", role);
    document.body.append(el);
  }
  return el;
}

/** localStorage that never throws (private mode): get returns null, set and remove do nothing. */
export const kept = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* lasts for this visit */ } },
};

/** A new element with attributes (class, role, aria-*, hidden ...) and text or children. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean> = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== false) e.setAttribute(k, v === true ? "" : v);
  e.append(...kids);
  return e;
}
