/**
 * Every <select> under a root is shown as a button with the app's own menu, the same on every system.
 * The <select> stays in the page, hidden, and stays the source of truth: the page reads its value and hears
 * its "change" exactly as before, so pages are written with plain selects. Where the pointer is a finger the
 * system's own picker is the better tool, so nothing is replaced there.
 *
 * Classes for lean.css: .selwrap, .selbtn, .ddmenu (.up and .end when it flips to stay in the window), .sel-native.
 */
import { el, stepKey } from "./dom";

const CHEVRON_SVG = '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>';
const CHECK_SVG = '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';
let CHEVRON = CHEVRON_SVG, CHECK = CHECK_SVG;

function enhance(sel: HTMLSelectElement) {
  if (sel.dataset.menu || sel.multiple) return;
  sel.dataset.menu = "1";
  const width = sel.offsetWidth;
  const name = (sel.getAttribute("aria-label") ?? (sel.getAttribute("aria-labelledby") && document.getElementById(sel.getAttribute("aria-labelledby")!)?.textContent) ?? sel.labels?.[0]?.textContent)?.trim() || false;
  const tr = sel.getAttribute("translate") === "no" && "no";
  const wrap = el("span", { class: "selwrap" });
  const btn = el("button", { type: "button", class: "selbtn", "aria-haspopup": "listbox", "aria-expanded": "false", "aria-label": name, translate: tr });
  const menu = el("div", { class: "ddmenu", role: "listbox", hidden: true, "aria-label": name, translate: tr });
  if (width) btn.style.minWidth = `${width}px`;
  sel.before(wrap);
  wrap.append(sel, btn, menu);
  sel.classList.add("sel-native");
  sel.tabIndex = -1;
  // a label's click lands on the hidden select: pass it on to the button
  sel.addEventListener("focus", () => btn.focus());

  const label = el("span");
  btn.innerHTML = CHEVRON;
  btn.prepend(label);
  const sync = () => {
    const text = sel.options[sel.selectedIndex]?.textContent ?? "";
    if (label.textContent !== text) label.textContent = text;
    btn.disabled = sel.disabled;
  };
  sync();
  sel.addEventListener("change", sync);
  (sel as HTMLSelectElement & { _sync?: () => void })._sync = sync;

  const items = () => [...menu.querySelectorAll<HTMLButtonElement>("button")];
  const onDoc = (e: Event) => { if (!wrap.contains(e.target as Node)) close(); };
  function open(focus: "current" | "first" | "last" = "current") {
    menu.innerHTML = "";
    for (const o of sel.options) {
      const it = el("button", { type: "button", role: "option", "aria-selected": String(o.selected), disabled: o.disabled }, el("span", {}, o.textContent ?? ""));
      if (o.selected) it.insertAdjacentHTML("beforeend", CHECK);
      it.onclick = () => {
        close(true);
        if (sel.value === o.value) return;
        sel.value = o.value;
        sel.dispatchEvent(new Event("input", { bubbles: true }));
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      };
      menu.append(it);
    }
    menu.hidden = false;
    menu.classList.remove("up", "end");
    // keep the menu inside the window: above the button near the foot, right-aligned near the right edge
    const b = btn.getBoundingClientRect(), m = menu.getBoundingClientRect();
    if (b.bottom + m.height + 12 > innerHeight && b.top > m.height + 12) menu.classList.add("up");
    if (b.left + m.width + 12 > innerWidth) menu.classList.add("end");
    btn.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", onDoc);
    const all = items();
    (focus === "first" ? all[0] : focus === "last" ? all[all.length - 1] : all.find((x) => x.getAttribute("aria-selected") === "true") ?? all[0])?.focus();
  }
  function close(refocus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onDoc);
    if (refocus) btn.focus();
  }
  btn.onclick = () => (menu.hidden ? open() : close());
  btn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); open(menu.hidden ? "current" : "first"); }
    else if (e.key === "ArrowUp") { e.preventDefault(); open("last"); }
  });
  let typed = "", typedAt = 0;
  menu.addEventListener("keydown", (e) => {
    const all = items(), i = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = stepKey(e.key, i, all.length);
    if (to !== null) { e.preventDefault(); all[to].focus(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "Tab") close();
    else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // typing a few letters jumps to the option that starts with them, as a system menu does
      typed = Date.now() - typedAt > 700 ? e.key : typed + e.key;
      typedAt = Date.now();
      const hit = all.find((b) => b.textContent!.trim().toLowerCase().startsWith(typed.toLowerCase()));
      if (hit) { e.preventDefault(); e.stopPropagation(); hit.focus(); }
    }
  });
}

/** icons: the markup of the arrow on the button and the tick beside the chosen option, to use the app's own icon set. */
export function startSelectMenus(root: HTMLElement, icons: { chevron?: string; check?: string } = {}) {
  CHEVRON = icons.chevron ?? CHEVRON_SVG;
  CHECK = icons.check ?? CHECK_SVG;
  if (!matchMedia("(pointer:fine)").matches) return;
  const scan = (el: Element) => {
    if (el instanceof HTMLSelectElement) enhance(el);
    else el.querySelectorAll("select").forEach(enhance);
  };
  scan(root);
  new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach((n) => { if (n instanceof Element) scan(n); });
  }).observe(root, { childList: true, subtree: true });
  // a page may set a select's value itself (a Reset button): after any click or change, the buttons say what the selects hold
  const resync = () => queueMicrotask(() => root.querySelectorAll<HTMLSelectElement & { _sync?: () => void }>("select[data-menu]").forEach((s) => s._sync?.()));
  root.addEventListener("click", resync);
  root.addEventListener("change", resync);
}
