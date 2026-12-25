/**
 * The language switch. Pages are written in English. With 中文 chosen, everything a page draws is put
 * through the phrase table in zh.ts as it lands in the document, so no page has to know about languages.
 * English stays the default; the choice is remembered. Switching reloads the page, which is the simplest
 * way to get every piece of text drawn again.
 */
import { ic } from "../components/icons";
import { STATUS_LINK, zhHref } from "../lib/twins";
import { zh } from "./zh";
import { dropdown, kept } from "../../lean";
import { APP } from "../../src/config";

export type Lang = "en" | "zh";
/** A page at a Chinese address of its own (/zh, a keyword with &lang=zh) is in Chinese for everyone. It does not change a choice made before, and is the choice of who made none. */
const addressed = document.documentElement.dataset.lang === "zh";
export const lang: Lang = addressed || kept.get("lang") === "zh" ? "zh" : "en";
if (addressed && !kept.get("lang")) kept.set("lang", "zh");

/** Draws the page again in the language just chosen: the same address, or the English one of a page that is at its Chinese address. */
function again() {
  const url = new URL(location.href);
  if (!url.searchParams.has("lang")) return location.reload();
  url.searchParams.delete("lang");
  location.assign(url);
}

/** Another language chosen by hand. The next page of the app tells the account (lib/me.ts), wherever on the site it was chosen. */
export const chooseLang = (l: Lang) => { kept.set("lang", l); kept.set("langNew", "1"); };

/** Attributes that hold words a person reads or hears. */
/** A link under the app's folder, as it stands in the page. */
const UNDER = `href="${APP}/`;
const ATTRS = ["title", "placeholder", "aria-label", "aria-description", "data-l"];
/** What the scan wrote, and code: never translated, even when a name happens to be a known phrase. */
const DATA = "pre, code, script, style, a.t, .tname a, svg .lbl, a[href^='https://chromewebstore.google.com/detail']:not(.btn):not([translate=yes]), [translate=no]";
/** A paragraph-sized element may be known as a whole (its words wrap tags); bigger ones are walked. */
const WHOLE_MAX = 1200;

function attrs(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a), to = v && zh(v);
    if (to && to !== v) el.setAttribute(a, to);
  }
}

function walk(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (node.parentElement?.closest(DATA)) return;
    const v = node.nodeValue ?? "", to = zh(v);
    // keep the spaces around the words: they separate this text from its neighbours
    const next = to === null ? v : v.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a: string, b: string) => a + to + b);
    // only a real change is written: writing the same words back would wake the observer again, for ever
    if (next !== v) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  if (el.matches(DATA)) return;
  attrs(el);
  if (el.childElementCount && el.innerHTML.length <= WHOLE_MAX) {
    // the phrase table writes links from the app's root ("/record"); on the page they carry the app's folder
    const html = el.innerHTML, bare = html.replaceAll(UNDER, 'href="/'), to = zh(bare);
    if (to !== null) {
      const next = bare === html ? to : to.replace(/href="(\/[^"]*)"/g, (all, h: string) => (html.includes(`href="${APP}${h}"`) ? `href="${APP}${h}"` : all));
      return void (next === html ? 0 : (el.innerHTML = next));
    }
  }
  el.childNodes.forEach(walk);
}

/** Start translating, when 中文 is the choice: what is on the page now, and whatever is drawn later. */
export function startI18n() {
  const root = document.documentElement;
  if (lang !== "zh") return;
  root.lang = "zh-CN";
  const title = () => { const to = zh(document.title); if (to && to !== document.title) document.title = to; };
  walk(document.body);
  // the plain pages (the blog, the manual, the terms, ...) have their Chinese versions at their own addresses
  document.querySelectorAll(`a[href^="/"], a[href="${STATUS_LINK}"]`).forEach((a) => { const h = a.getAttribute("href")!, to = zhHref(h); if (to !== h) a.setAttribute("href", to); });
  title();
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "childList") m.addedNodes.forEach(walk);
      else if (m.type === "characterData") walk(m.target);
      else if (m.target instanceof Element) attrs(m.target);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  const head = document.querySelector("title");
  if (head) new MutationObserver(title).observe(head, { childList: true, characterData: true, subtree: true });
  root.classList.add("i18n");
}

const CHEVRON = ic("down");
const CHECK = ic("check");
/** Each language named in itself, so a reader finds theirs whichever one the page is in now. */
const LANGS: { id: Lang; short: string; name: string; tag: string }[] = [
  { id: "en", short: "EN", name: "English", tag: "en" },
  { id: "zh", short: "中文", name: "中文", tag: "zh-CN" },
];

/**
 * The language menu in the rail: a small pill naming the current language opens a list of all of them. The blog's
 * pages are in one language each: they say which one (now) and what a choice does (go) instead of drawing again.
 */
export function bindLangButton(btn: HTMLElement, now: Lang = lang, go: (l: Lang) => void = again) {
  const box = btn.parentElement!;
  const cur = LANGS.find((l) => l.id === now)!;
  btn.innerHTML = `<span lang="${cur.tag}">${cur.short}</span>${CHEVRON}`;
  btn.setAttribute("translate", "no");
  btn.setAttribute("aria-haspopup", "menu");
  btn.setAttribute("aria-expanded", "false");
  // the menu is kept out of the phrase table (its names are in their own languages), so its label is set here
  btn.setAttribute("aria-label", now === "zh" ? "语言" : "Language");
  btn.title = btn.getAttribute("aria-label")!;

  const menu = document.createElement("div");
  menu.className = "ddmenu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("translate", "no");
  menu.hidden = true;
  for (const l of LANGS) {
    const it = document.createElement("button");
    it.type = "button";
    it.setAttribute("role", "menuitemradio");
    it.setAttribute("aria-checked", String(l.id === now));
    it.lang = l.tag;
    it.innerHTML = `<span>${l.name}</span>${l.id === now ? CHECK : ""}`;
    it.onclick = () => {
      p.close();
      if (l.id === now) return;
      chooseLang(l.id);
      go(l.id);
    };
    menu.append(it);
  }
  box.append(menu);
  const p = dropdown({ button: btn, panel: menu, inside: box, current: () => menu.querySelector<HTMLElement>('[aria-checked="true"]') });
}
