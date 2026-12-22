/**
 * The language switch. Pages are written in English. With 中文 chosen, everything a page draws is put
 * through the phrase table in zh.ts as it lands in the document, so no page has to know about languages.
 * English stays the default; the choice is remembered. Switching reloads the page, which is the simplest
 * way to get every piece of text drawn again.
 */
import { ic } from "../components/icons";
import { zh } from "./zh";
import { kept } from "../../lean";
import { APP } from "../../src/config";

export type Lang = "en" | "zh";
export const lang: Lang = kept.get("lang") === "zh" ? "zh" : "en";

/** Attributes that hold words a person reads or hears. */
/** A link under the app's folder, as it stands in the page. */
const UNDER = `href="${APP}/`;
const ATTRS = ["title", "placeholder", "aria-label", "data-l"];
/** What the scan wrote, and code: never translated, even when a name happens to be a known phrase. */
const DATA = "pre, code, script, style, a.t, .tname a, svg .lbl, a[href^='https://chromewebstore.google.com/detail']:not(.btn), [translate=no]";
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

/** The language menu in the rail: a small pill naming the current language opens a list of all of them. */
export function bindLangButton(btn: HTMLElement) {
  const box = btn.parentElement!;
  const cur = LANGS.find((l) => l.id === lang)!;
  btn.innerHTML = `<span lang="${cur.tag}">${cur.short}</span>${CHEVRON}`;
  btn.setAttribute("translate", "no");
  btn.setAttribute("aria-haspopup", "menu");
  btn.setAttribute("aria-expanded", "false");
  // the menu is kept out of the phrase table (its names are in their own languages), so its label is set here
  btn.setAttribute("aria-label", lang === "zh" ? "语言" : "Language");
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
    it.setAttribute("aria-checked", String(l.id === lang));
    it.lang = l.tag;
    it.innerHTML = `<span>${l.name}</span>${l.id === lang ? CHECK : ""}`;
    it.onclick = () => {
      close();
      if (l.id === lang) return;
      kept.set("lang", l.id);
      location.reload();
    };
    menu.append(it);
  }
  box.append(menu);
  const items = () => [...menu.querySelectorAll<HTMLButtonElement>("button")];

  const onDoc = (e: Event) => { if (!box.contains(e.target as Node)) close(); };
  function open(focus: "current" | "first" | "last" = "current") {
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", onDoc);
    const all = items();
    (focus === "first" ? all[0] : focus === "last" ? all[all.length - 1] : all.find((b) => b.getAttribute("aria-checked") === "true") ?? all[0]).focus();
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
    if (e.key === "ArrowDown") { e.preventDefault(); open("first"); }
    else if (e.key === "ArrowUp") { e.preventDefault(); open("last"); }
  });
  menu.addEventListener("keydown", (e) => {
    const all = items(), i = all.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => { e.preventDefault(); all[(n + all.length) % all.length].focus(); };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); close(true); }
    else if (e.key === "Tab") close();
  });
}
