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
// the panel in its frame (the extension's own page) takes the theme chosen here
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

// ---- the hero's picture answers (src/landing.ts drew it)
const sky = document.querySelector<SVGSVGElement>(".lpsky svg");
if (sky) {
  const keyed = (el: Element, act: () => void) => {
    el.addEventListener("click", act);
    el.addEventListener("keydown", (e) => { const k = (e as KeyboardEvent).key; if (k === "Enter" || k === " ") { e.preventDefault(); act(); } });
  };
  // the sun and the moon are the theme button, again
  for (const sw of sky.querySelectorAll(".lpsw")) keyed(sw, () => document.getElementById("theme")?.click());

  // a tile lit: it turns orange, the large tile above shows its mark, and the line under the picture names it
  const uses = [...sky.querySelectorAll<SVGGElement>(".lpuse")], say = document.getElementById("lpsay"), leadMark = sky.querySelector(".lpleadic > g");
  const idle = say?.textContent ?? "", idleMark = leadMark?.innerHTML ?? "";
  const names = sky.querySelectorAll(".lpname");
  let lit: SVGGElement | null = null, touched = 0, over = false;
  const light = (t: SVGGElement | null) => {
    if (t === lit) return;
    lit?.classList.remove("on");
    lit = t;
    t?.classList.add("on");
    if (say) say.textContent = t?.getAttribute("aria-label") ?? idle;
    for (const n of names) n.textContent = t?.getAttribute("aria-label") ?? "";
    if (leadMark) leadMark.innerHTML = t?.querySelector(".lift > g")?.innerHTML ?? idleMark;
  };
  // where the picture is cut to its middle some tiles lie outside the window: those are left out of the keys' round and of the turns
  const seen = () => { const w = document.documentElement.clientWidth; return uses.filter((t) => { const r = t.getBoundingClientRect(), mid = r.left + r.width / 2; return mid > 0 && mid < w; }); };
  const stop = () => { const round = seen(); if (!round.some((t) => t.tabIndex === 0)) { for (const t of uses) t.tabIndex = -1; if (round[0]) round[0].tabIndex = 0; } };
  stop();
  addEventListener("resize", stop);
  uses.forEach((t) => {
    const mine = () => { touched = Date.now(); light(t); };
    t.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") mine(); });
    t.addEventListener("focus", mine);
    t.addEventListener("click", mine);
    t.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const round = seen(), next = round[(round.indexOf(t) + step + round.length) % round.length] ?? t;
      t.tabIndex = -1; next.tabIndex = 0; next.focus();
    });
  });
  sky.addEventListener("pointerenter", () => { over = true; });
  sky.addEventListener("pointerleave", () => { over = false; touched = Date.now(); });
  // left alone, the orange moves on by itself every few seconds; anyone who asked for less motion keeps a still picture
  if (uses.length && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let turn = 0;
    setInterval(() => {
      if (document.hidden || over || sky.contains(document.activeElement) || Date.now() - touched < 8000) return;
      const round = seen();
      if (!round.length) return;
      turn = (turn + 5) % round.length;
      light(round[turn]!);
    }, 3200);
  }

  // the empty place takes an idea, where checking one is on
  const slot = sky.querySelector<SVGGElement>(".lpslot"), ask = document.querySelector<HTMLFormElement>("#lpidea");
  if (slot && ask) {
    const input = ask.querySelector("input")!;
    slot.classList.add("can");
    slot.setAttribute("role", "button");
    slot.setAttribute("tabindex", "0");
    slot.setAttribute("aria-label", input.getAttribute("aria-label") ?? "");
    const shut = (back: boolean) => { ask.hidden = true; if (back) slot.focus(); };
    keyed(slot, () => {
      const at = slot.getBoundingClientRect(), box = ask.parentElement!.getBoundingClientRect();
      ask.style.top = `${at.top + at.height / 2 - box.top}px`;
      ask.hidden = false;
      touched = Date.now() + 3600_000;
      input.focus();
    });
    ask.addEventListener("keydown", (e) => { if (e.key === "Escape") shut(true); });
    // a press on the button does not always move the focus to it (Safari), so the box waits a moment before it goes
    let held = false;
    ask.addEventListener("pointerdown", () => { held = true; setTimeout(() => { held = false; }, 500); });
    ask.addEventListener("focusout", () => setTimeout(() => { if (!held && !ask.contains(document.activeElement)) { touched = Date.now(); shut(false); } }, 120));
  }
}

