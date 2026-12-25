/**
 * Runs in the page, when the toolbar icon is pressed there: slides the panel in, or out when it is there. It is sent over as text
 * (chrome.scripting), so it may use nothing from outside itself. `how`: a press toggles, the next page of the website keeps it.
 * Gives back whether the panel is open.
 */
export function slide(src: string, how: "toggle" | "keep" | "shut"): boolean {
  const ID = "nichedawn-panel", there = document.getElementById(ID), still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  const move = (el: Element, away: boolean) => el.animate([{ transform: "translateX(calc(100% + 16px))" }, { transform: "none" }], { duration: still ? 0 : away ? 160 : 260, easing: "cubic-bezier(.22,1,.36,1)", direction: away ? "reverse" : "normal", fill: "both" });
  if (there) {
    if (how === "keep") return true;
    void move(there, true).finished.then(() => there.remove());
    return false;
  }
  if (how === "shut") return false;
  const host = document.createElement("div"), frame = document.createElement("iframe");
  host.id = ID;
  host.style.cssText = "all:initial;position:fixed;top:8px;right:8px;bottom:8px;width:min(384px,calc(100vw - 16px));z-index:2147483647;border-radius:12px;box-shadow:0 0 0 1px rgb(0 0 0/.1),0 12px 40px rgb(0 0 0/.22);overflow:hidden";
  frame.src = src;
  frame.title = "Nichedawn";
  frame.allow = "clipboard-write";
  frame.style.cssText = "display:block;width:100%;height:100%;border:0";
  host.attachShadow({ mode: "closed" }).append(frame);
  document.documentElement.append(host);
  if (how === "toggle") { move(host, false); frame.addEventListener("load", () => frame.focus(), { once: true }); }
  return true;
}
/** Pages that take the panel: ordinary websites. Chrome lets no extension into its own pages and its store. */
export const slidesOn = (url: string | undefined): url is string => !!url && /^https?:\/\//.test(url) && !/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)(\/|$)/.test(url);
export const siteOfTab = (url: string) => new URL(url).hostname.replace(/^www\./, "");
