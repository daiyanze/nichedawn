/**
 * Tooltips for charts and small marks: any element with data-v (the value, bold) and data-l (its label).
 * One shared tip element follows the pointer and also shows on keyboard focus, so nothing needs a mouse.
 */
import { el, single } from "./dom";

/** Hide the tip (call it before each page is drawn). */
export const hideTip = () => { const t = document.getElementById("tip"); if (t) t.style.display = "none"; };

export function bindTips(root: ParentNode) {
  const tip = single("tip", "tooltip");
  const hide = () => (tip.style.display = "none");
  root.querySelectorAll<SVGElement | HTMLElement>("[data-v]").forEach((t) => {
    // a mark that already says how it takes the focus keeps it: tabindex="-1" for many small bars whose numbers stand beside them
    if (!t.hasAttribute("tabindex")) t.setAttribute("tabindex", "0");
    const show = (e: Event) => {
      tip.replaceChildren(el("b", {}, t.dataset.v ?? ""), el("span", {}, t.dataset.l ?? ""));
      tip.style.display = "block";
      const r = t.getBoundingClientRect(), pe = e as PointerEvent;
      const x = pe.clientX ?? r.left + r.width / 2, y = pe.clientY ?? r.top;
      tip.style.left = `${Math.min(x + 12, innerWidth - tip.offsetWidth - 8)}px`;
      tip.style.top = `${Math.max(y - tip.offsetHeight - 10, 8)}px`;
    };
    for (const [ev, fn] of [["pointermove", show], ["focus", show], ["pointerleave", hide], ["blur", hide]] as const) t.addEventListener(ev, fn);
  });
}
