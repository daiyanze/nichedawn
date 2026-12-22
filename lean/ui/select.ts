/**
 * Every <select> under a root is shown as a button with the app's own menu, the same on every system.
 * The <select> stays in the page, hidden, and stays the source of truth: the page reads its value and hears
 * its "change" exactly as before, so pages are written with plain selects. Where the pointer is a finger the
 * system's own picker is the better tool, so nothing is replaced there.
 *
 * Classes for lean.css: .selwrap, .selbtn, .ddmenu (.up and .end when it flips to stay in the window), .sel-native.
 */
import { el } from "./dom";
import { dropdown } from "./popover";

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

  // the options are listed again at each opening: the page may have changed them
  function fill() {
    menu.innerHTML = "";
    for (const o of sel.options) {
      const it = el("button", { type: "button", role: "option", "aria-selected": String(o.selected), disabled: o.disabled }, el("span", {}, o.textContent ?? ""));
      if (o.selected) it.insertAdjacentHTML("beforeend", CHECK);
      it.onclick = () => {
        p.close(true);
        if (sel.value === o.value) return;
        sel.value = o.value;
        sel.dispatchEvent(new Event("input", { bubbles: true }));
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      };
      menu.append(it);
    }
  }
  const p = dropdown({ button: btn, panel: menu, inside: wrap, flip: true, arrowsOpenOn: "current", onOpen: fill, current: () => menu.querySelector<HTMLElement>('[aria-selected="true"]') });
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
