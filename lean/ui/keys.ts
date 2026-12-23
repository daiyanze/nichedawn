/**
 * Keyboard shortcuts in one place.
 *
 *   mod    Cmd (Mac) or Ctrl plus a key; works while typing too.        { k: () => palette.toggle() }
 *   keys   single keys, ignored while typing in a field.                { "/": focusSearch, j: rows.next }
 *   go     g then a letter within 1.5 s, ignored while typing.          { t: () => router.go("/") }
 *
 * A handler that returns false lets the key keep its usual meaning; anything else stops it.
 * onGo(true) runs when g is pressed (show the letters), onGo(false) when the moment has passed.
 */
export interface KeyOptions {
  mod?: Record<string, (e: KeyboardEvent) => unknown>;
  keys?: Record<string, (e: KeyboardEvent) => unknown>;
  go?: Record<string, () => void>;
  onGo?: (on: boolean) => void;
  /** While this is true no single key or g-key is taken (a dialog is open). */
  paused?: () => boolean;
}

export const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
/** "⌘K" on a Mac, "Ctrl K" elsewhere. */
export const modLabel = (key: string) => (MAC ? `⌘${key.toUpperCase()}` : `Ctrl ${key.toUpperCase()}`);

/** True while the keys belong to something being typed in. */
export const typing = (t: EventTarget | null) =>
  typeof HTMLElement !== "undefined" && t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function startKeys(o: KeyOptions) {
  let gAt = 0, gTimer = 0;
  const gOff = () => { if (gAt) o.onGo?.(false); gAt = 0; clearTimeout(gTimer); };
  document.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && o.mod?.[k]) {
      if (o.mod[k](e) !== false) e.preventDefault();
      return;
    }
    if (o.paused?.() || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || typing(e.target)) return;
    if (gAt && Date.now() - gAt < 1500) {
      const run = o.go?.[k];
      gOff();
      if (run) { e.preventDefault(); run(); }
      return;
    }
    if (k === "g" && o.go && Object.keys(o.go).length) {
      gAt = Date.now();
      o.onGo?.(true);
      gTimer = window.setTimeout(gOff, 1500);
      return;
    }
    const h = o.keys?.[e.key] ?? o.keys?.[k];
    if (h && h(e) !== false) e.preventDefault();
  });
}

/**
 * j/k over the rows of a table: next() and prev() move a marker class (kcur) down and up the rows of the first
 * table under root() that has visible rows (one with data-skip is passed over); open() follows the first link in the marked row.
 */
export function rowWalker(root: () => ParentNode, cls = "kcur") {
  const rows = () => [...(root().querySelector("table tbody")?.querySelectorAll<HTMLTableRowElement>("tr:not([data-skip])") ?? [])].filter((r) => r.offsetParent !== null);
  function step(by: number) {
    const all = rows();
    if (!all.length) return;
    const cur = all.findIndex((r) => r.classList.contains(cls));
    const next = all[Math.max(0, Math.min(all.length - 1, cur < 0 ? (by > 0 ? 0 : all.length - 1) : cur + by))];
    all.forEach((r) => r.classList.toggle(cls, r === next));
    next.scrollIntoView({ block: "nearest" });
  }
  return {
    next: () => step(1),
    prev: () => step(-1),
    /** Follows the marked row's link; false when no row is marked. */
    open: () => {
      const link = root().querySelector<HTMLAnchorElement>(`tr.${cls} a[href]`);
      if (!link) return false;
      link.click();
      return true;
    },
  };
}
