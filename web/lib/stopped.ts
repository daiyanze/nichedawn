/**
 * What the administrator stopped (src/switches.ts) is not spoken of in the app. The Worker leaves its rows out of the rail (web/index.html).
 * The pages write their links as always, and this takes out the dead ones as they land in the document, so no page has to think of them. A
 * sentence or a block that speaks of a feature asks itself, with <On f="replay">.
 */
import type { Feature } from "../../src/me";
import { stoppedHref } from "../../src/switches";
import { me, ready } from "./me";

export const stopped = (f: Feature): boolean => !!me.peek().off?.includes(f);

/** A button goes; in a sentence or a table the words stay, and are no link. */
function take(root: Element, off: Feature[]) {
  const links = [...root.querySelectorAll("a[href]")];
  if (root.matches("a[href]")) links.push(root);
  for (const a of links) {
    if (!stoppedHref(a.getAttribute("href")!, off, location.origin)) continue;
    if (a.matches(".btn, .acts a")) a.classList.add("offbtn");
    a.removeAttribute("href");
  }
}

/** After startI18n: a phrase is known with its links. */
export async function startStopped() {
  const { off } = await ready;
  if (!off?.length) return;
  take(document.body, off);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "childList") m.addedNodes.forEach((n) => { if (n instanceof Element) take(n, off); });
      else if (m.target instanceof Element && m.target.hasAttribute("href")) take(m.target, off);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
}
