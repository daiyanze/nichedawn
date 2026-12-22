/**
 * The shell of the site: the rail (fold, width, the last scans, theme, language) and the start of everything.
 * Each page is a file in pages/, at the address its path names (routes.gen.ts is made from the folder by
 * lean/fsroutes.ts); its code is downloaded the first time it is opened. Pages are drawn in the browser from small JSON files the scan wrote in advance, so the
 * server only hands out files. Moving between pages, reading files and the shared widgets come from lean/.
 */
import { hideTip, startRouter, stripBase, type RouteDef, startSelectMenus, themeButton, watchExternal } from "../lean";
import type { DayMeta } from "../src/types";
import { routes } from "./routes.gen";
import { app, BASE, bindTips, data, esc, fmt, go, kept, load, q, useRouter } from "./lib/site";
import { EXTERNAL_REL } from "./lib/links";
import { bindLangButton, startI18n } from "./shell/i18n";
import { ic } from "./components/icons";
import { startKeyboard } from "./shell/palette";
import { startInstall } from "./shell/install";

type Days = Record<string, DayMeta>;

const rail = document.querySelector<HTMLElement>(".rail")!, menu = document.getElementById("menu")!;
// ---------------------------------------------------------------- pages by address

/** Drawn for an address no page claims: Today. */
const home = routes.find(([p]) => p === "/")![1] as RouteDef;

function startPages() {
  useRouter(startRouter({
    outlet: app,
    // the page and the footer under it scroll together
    scroller: document.getElementById("scroll")!,
    panel: document.querySelector<HTMLElement>(".panel")!,
    routes,
    notFound: home.page,
    // the message where the page would be, with a way to try again; a page file can export its own error()
    onError: (e) => {
      app.innerHTML = `<p class="err">Could not load the data: ${esc(e instanceof Error ? e.message : e)}</p><p><a href="${esc(location.pathname + location.search)}">Try again</a></p>`;
    },
    before: (ctx) => {
      hideTip();
      if (ctx.path.split("?")[0] === "/trends") {
        // Keyword trends lives on in Explore: its Compare view, over all terms
        const to = new URLSearchParams([["scope", "all"], ["view", "compare"], ...new URLSearchParams(location.search).getAll("t").map((t) => ["t", t] as [string, string])]);
        history.replaceState(null, "", "/terms?" + to.toString());
      }
      const p = stripBase(location.pathname, BASE);
      document.querySelectorAll(".nav a").forEach((a) => a.toggleAttribute("aria-current", stripBase((a as HTMLAnchorElement).pathname, BASE) === (p.startsWith("/day/") ? "/stats" : p.startsWith("/method/") ? "/method" : p === "/dev" ? "/devs" : p === "/item" || p === "/store" ? "/items" : p)));
      rail.classList.remove("open");
      menu.setAttribute("aria-expanded", "false");
    },
    // The app lives under /app: pages write their addresses from its root ("/terms") and the router puts /app in front.
    base: BASE,
    // Every page is drawn here; only files, the data API, the MCP endpoint and the icons go to the server.
    serverPaths: /^\/(api|data|mcp|icon)(\/|$)/,
    // the files a page reads come from its own reads(), fetched with its code when a link to it is pointed at
    load: (url) => data.load(url, { signal: null }),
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
startKeyboard({
  go,
  load: (url) => load(url, { signal: null }),
  // what was typed, as a search: the idea checked now, or extensions by name
  palette: (raw) => (raw ? [
    { group: "Search", label: "Check the idea", tail: raw, run: () => go(`/check?t=${q(raw)}`) },
    { group: "Search", label: "Search extensions for", tail: raw, run: () => go(`/items?q=${q(raw)}`) },
  ] : []),
});
startInstall();
startPages();
