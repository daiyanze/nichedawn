/**
 * The shell of the site: the rail (fold, width, the last scans, theme, language) and the start of everything.
 * The pages are listed in features.ts by block (Decide, Evidence, Data); each page's code is downloaded the
 * first time it is opened. Pages are drawn in the browser from small JSON files the scan wrote in advance, so the
 * server only hands out files. Moving between pages, reading files and the shared widgets come from lean/.
 */
import { combine, hideTip, startRouter, startSelectMenus, themeButton, watchExternal } from "../lean";
import type { DayMeta } from "../src/types";
import { data, decide, evidence, home } from "./features";
import { app, bindTips, esc, fmt, go, kept, load, useRouter } from "./site";
import { EXTERNAL_REL } from "./ui";
import { bindLangButton, startI18n } from "./i18n";
import { ic } from "./icons";
import { startKeyboard } from "./palette";
import { startInstall } from "./install";

type Days = Record<string, DayMeta>;

const rail = document.querySelector<HTMLElement>(".rail")!, menu = document.getElementById("menu")!;
// ---------------------------------------------------------------- pages by address

/** Every page, from the three blocks of features.ts. */
const site = combine([decide, evidence, data]);

function startPages() {
  useRouter(startRouter({
    outlet: app,
    // the page and the footer under it scroll together
    scroller: document.getElementById("scroll")!,
    panel: document.querySelector<HTMLElement>(".panel")!,
    routes: site.routes,
    notFound: home,
    onError: (e) => { app.innerHTML = `<p class="err">Could not load the data: ${esc(e instanceof Error ? e.message : e)}</p>`; },
    before: () => {
      hideTip();
      if (location.pathname === "/trends") {
        // Keyword trends lives on in Explore: its Compare view, over all terms
        const to = new URLSearchParams([["scope", "all"], ["view", "compare"], ...new URLSearchParams(location.search).getAll("t").map((t) => ["t", t] as [string, string])]);
        history.replaceState(null, "", "/terms?" + to.toString());
      }
      const p = location.pathname;
      document.querySelectorAll(".nav a").forEach((a) => a.toggleAttribute("aria-current", (a as HTMLAnchorElement).pathname === (p.startsWith("/day/") ? "/stats" : p === "/dev" ? "/devs" : p === "/item" ? "/items" : p)));
      rail.classList.remove("open");
      menu.setAttribute("aria-expanded", "false");
    },
    // Every page is drawn here; only files, the data API, the MCP endpoint and the icons go to the server.
    serverPaths: /^\/(api|data|mcp|icon)(\/|$)/,
    prefetch: site.prefetch,
    load,
  }));
}

// An extension icon the scan has not seen (or Google no longer has): keep the grey tile, drop the broken-image mark.
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
document.addEventListener("error", (e) => {
  const img = e.target;
  if (img instanceof HTMLImageElement && img.classList.contains("ico") && img.src !== BLANK) img.src = BLANK;
}, true);

// Links that leave the site open in a new tab with rel="nofollow": the rail now, every page as it is drawn.
watchExternal(EXTERNAL_REL);

// ---------------------------------------------------------------- theme

/** The button flips light/dark and remembers it; with nothing saved, the page follows the system. */
{
  // the window's own title bar (an installed app, a phone's status bar) takes the colour behind the rail
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  themeButton(document.getElementById("theme"), (t) => { if (bar) bar.content = t === "dark" ? "#000000" : "#f4f4f5"; });
}

// A "?" help box closes on a click outside it and on Escape.
document.addEventListener("click", (e) => {
  document.querySelectorAll<HTMLDetailsElement>("details.help[open]").forEach((d) => { if (!d.contains(e.target as Node)) d.open = false; });
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") document.querySelectorAll<HTMLDetailsElement>("details.help[open]").forEach((d) => { d.open = false; d.querySelector("summary")?.focus(); });
});

// ---------------------------------------------------------------- rail

/**
 * The rail folds to a strip of icons (its button, or Cmd/Ctrl+B) and is as wide as it was last dragged:
 * the edge between it and the panel is a handle. Both are remembered on this device.
 */
{
  const root = document.documentElement, fold = document.getElementById("fold")!, grip = document.getElementById("grip")!;
  const folded = () => root.dataset.rail === "icons";
  const label = () => {
    const text = folded() ? "Show the sidebar" : "Fold the sidebar";
    fold.setAttribute("aria-label", text);
    fold.title = text;
    fold.setAttribute("aria-pressed", String(folded()));
  };
  const toggle = () => {
    if (folded()) delete root.dataset.rail; else root.dataset.rail = "icons";
    kept.set("rail", folded() ? "icons" : null);
    label();
  };
  fold.onclick = toggle;
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "b") { e.preventDefault(); toggle(); }
  });
  // folded, a row shows only its icon: its name is the tooltip
  document.querySelectorAll<HTMLAnchorElement>(".nav a").forEach((a) => { a.title = a.dataset.name ?? ""; });
  label();

  const MIN = 200, MAX = 360;
  const setW = (w: number) => {
    const v = Math.round(Math.max(MIN, Math.min(MAX, w)));
    root.style.setProperty("--rail-w", `${v}px`);
    kept.set("railw", String(v));
  };
  grip.addEventListener("pointerdown", (e) => {
    if (folded()) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    root.classList.add("sizing");
    const move = (ev: PointerEvent) => setW(ev.clientX);
    const up = () => { root.classList.remove("sizing"); grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  });
  grip.addEventListener("dblclick", () => { root.style.removeProperty("--rail-w"); kept.set("railw", null); });
  grip.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setW(rail.offsetWidth + (e.key === "ArrowLeft" ? -16 : 16));
  });
}

// On a narrow window the pages list folds under a Menu button.
menu.onclick = () => menu.setAttribute("aria-expanded", String(rail.classList.toggle("open")));

/** The foot of the rail: the last 14 scans as squares (darker = more terms worth a look), and the newest in words. The same line ends with Install app (install.ts). */
const SLOTS = 14;
load<Days>("/data/index/days.json", { signal: null }).then((days) => {
  const ds = Object.keys(days).sort().slice(-SLOTS), box = document.getElementById("scans")!;
  if (!ds.length) return;
  const latest = ds[ds.length - 1], m = days[latest], calls = (d: DayMeta) => (d.go || 0) + (d.watch || 0);
  const cell = (d: string) => {
    const x = days[d], n = calls(x);
    return `<a href="/day/${d}" style="--c:var(--sh${x.go ? 3 : n > 1 ? 2 : n ? 1 : 0})" aria-label="Scan of ${d}" data-v="${d}" data-l="${fmt(x.new)} new extensions, ${x.go || 0} to build, ${x.watch || 0} to watch"></a>`;
  };
  document.getElementById("scancells")!.innerHTML = "<i></i>".repeat(SLOTS - ds.length) + ds.map(cell).join("");
  document.getElementById("scanday")!.innerHTML = `<a href="/day/${latest}">Scan of ${latest.slice(5)}</a>`;
  document.getElementById("nterms")!.textContent = m.checked ? String(m.checked) : "";
  bindTips(box);
}).catch(() => { /* the page itself reports a data error */ });

bindLangButton(document.getElementById("lang")!);
startI18n();
startSelectMenus(app, { chevron: ic("down"), check: ic("check") });
startKeyboard({ go, load: (url) => load(url, { signal: null }), palette: site.palette });
startInstall();
startPages();
