/**
 * What both panels need of the page they run in: the language, the theme and a place to keep things. The site shows the panel over a website
 * on its landing page too (scripts/build.ts), where there is no chrome.*: the site's own language and theme choices apply there.
 */
import type { Area } from "./cache";
import { INSTALLED } from "./config";
import { langOf, type Lang } from "./i18n";

const kept = (k: string) => { if (INSTALLED) return null; try { return localStorage.getItem(k); } catch { return null; } };
export const L: Lang = kept("lang") === "zh" ? "zh" : kept("lang") ? "en" : langOf(INSTALLED ? chrome.i18n.getUILanguage() : navigator.language);
document.documentElement.lang = L === "zh" ? "zh-Hans" : "en";
{ const t = kept("theme"); if (t === "dark" || t === "light") document.documentElement.dataset.theme = t; }

/** As a page there is no chrome.storage: answers are kept for as long as the page is open. */
function memory(): Area {
  const m = new Map<string, unknown>();
  return {
    get: async (keys) => Object.fromEntries((keys ?? [...m.keys()]).filter((k) => m.has(k)).map((k) => [k, m.get(k)])),
    set: async (items) => { for (const [k, v] of Object.entries(items)) m.set(k, v); },
    remove: async (keys) => { for (const k of keys) m.delete(k); },
  };
}
/** An extension's icon, from Google itself; a grey square where none is known or none loads. */
export function logo(url?: string): HTMLElement {
  const blank = document.createElement("span");
  blank.className = "logo blank";
  if (!url) return blank;
  const img = document.createElement("img");
  Object.assign(img, { className: "logo", src: `${url}=s64`, alt: "", decoding: "sync" });
  img.addEventListener("error", () => img.replaceWith(blank));
  return img;
}
export const area: Area = INSTALLED ? chrome.storage.local : memory();
