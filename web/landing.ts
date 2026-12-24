/**
 * The landing page's script (web/landing/index.html, served at /). The page is plain HTML; this only makes its
 * theme button and language menu work, and puts it through the Chinese phrase table when 中文 is the choice.
 */
import { themeButton, watchExternal } from "../lean";
import type { Me } from "../src/me";
import { EXTERNAL_REL } from "./lib/links";
import { bindBarMenu } from "./shell/barmenu";
import { startTopUp } from "./lib/topup";
import { bindLangButton, lang, startI18n } from "./shell/i18n";

const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
// the side panel in its frame (the extension's own page) takes the theme chosen here
const framed = () => document.querySelectorAll<HTMLIFrameElement>("iframe.lppanel");
themeButton(document.getElementById("theme"), (t) => {
  if (bar) bar.content = t === "dark" ? "#0c0c0c" : "#ffffff";
  framed().forEach((f) => { try { f.contentDocument!.documentElement.dataset.theme = t; } catch { /* not loaded yet: it reads the choice itself */ } });
});
watchExternal(EXTERNAL_REL);
bindBarMenu(document.getElementById("barmenu"));

// An extension icon Google no longer has: keep the grey tile, drop the broken-image mark.
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const blank = (img: unknown) => { if (img instanceof HTMLImageElement && img.classList.contains("ico") && img.src !== BLANK) img.src = BLANK; };
document.addEventListener("error", (e) => blank(e.target), true);
// one that failed before this script ran
document.querySelectorAll<HTMLImageElement>("img.ico").forEach((img) => { if (img.complete && !img.naturalWidth) blank(img); });

// "Log in" for a visitor who is not, once the site has accounts
const login = document.getElementById("login");
if (login) void fetch("/api/me").then((r) => r.json() as Promise<Me>).then((m) => { login.hidden = m.login === "off" || !!m.user; }).catch(() => { /* it stays out of sight */ });

// each language has its own address
bindLangButton(document.getElementById("lang")!, lang, (l) => location.assign(l === "zh" ? "/zh" : "/"));
startI18n();
startTopUp();

// ---- the examples to try (src/landing.ts wrote them, with made-up keywords): what is shown follows the clicks
// one of several: a keyword's reading, an answer to a question
for (const box of document.querySelectorAll<HTMLElement>("[data-pick]")) {
  box.addEventListener("click", (e) => {
    const btn = (e.target as Element).closest<HTMLElement>("[data-show]");
    if (!btn) return;
    for (const b of box.querySelectorAll<HTMLElement>("[data-show]")) b.setAttribute("aria-pressed", String(b === btn));
    for (const p of box.querySelectorAll<HTMLElement>("[data-panel]")) p.hidden = p.dataset.panel !== btn.dataset.show;
  });
}
// the keyword table: a call to keep, a column to sort by (again for the other way), a row to open
for (const box of document.querySelectorAll<HTMLElement>("[data-table]")) {
  const table = box.querySelector("table")!, bodies = () => [...table.tBodies];
  let sorted = "", down = false;
  box.addEventListener("click", (e) => {
    const t = e.target as Element;
    const filter = t.closest<HTMLElement>("[data-filter]"), sort = t.closest<HTMLElement>("[data-sort]"), row = t.closest<HTMLElement>("tr.main");
    if (filter) {
      for (const b of box.querySelectorAll<HTMLElement>("[data-filter]")) b.setAttribute("aria-pressed", String(b === filter));
      for (const b of bodies()) b.hidden = !!filter.dataset.filter && b.dataset.call !== filter.dataset.filter;
    } else if (sort) {
      const key = sort.dataset.sort!;
      // words and calls start from the top of their order, numbers from the biggest
      down = sorted === key ? !down : key !== "term" && key !== "order";
      sorted = key;
      const val = (b: HTMLElement) => (key === "term" ? b.dataset.term! : Number(b.dataset[key]));
      const list = bodies().sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * (down ? -1 : 1); });
      table.append(...list);
      for (const h of table.querySelectorAll("th")) h.removeAttribute("aria-sort");
      sort.closest("th")!.setAttribute("aria-sort", down ? "descending" : "ascending");
    } else if (row) {
      const more = row.nextElementSibling as HTMLElement, open = more.hidden;
      more.hidden = !open;
      row.querySelector(".lprowbtn")!.setAttribute("aria-expanded", String(open));
    }
  });
}
