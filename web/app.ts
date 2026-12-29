/**
 * The shell of the site: the rail (fold, width, the last scans, theme, language) and the start of everything.
 * Each page is a file in pages/, at the address its path names (routes.gen.ts is made from the folder by
 * lean/fsroutes.ts); its code is downloaded the first time it is opened. Pages are drawn in the browser from small JSON files the scan wrote in advance, so the
 * server only hands out files. Moving between pages, reading files and the shared widgets come from lean/.
 */
import { ChunkError, hideTip, matchRoute, notFound, setQuery, startRouter, stripBase, startSelectMenus, themeButton, watchExternal } from "../lean";
import type { DayMeta } from "../src/types";
import { routes } from "./routes.gen";
import { app, BASE, data, esc, kept, load, q, useRouter, send } from "./lib/site";
import { EXTERNAL_REL } from "./lib/links";
import { bindLangButton, lang, startI18n } from "./shell/i18n";
import { ic } from "./components/icons";
import { startKeyboard } from "./shell/palette";
import { startInstall } from "./shell/install";
import { startAccount } from "./shell/account";
import { readWaiting, startAdmin } from "./shell/admin";
import { closedNote, endedNote, loginInstead, overNote } from "./components/login";
import { lostPage } from "./components/lost";
import { useAt } from "../src/features";
import { hostIn } from "../src/sitehost";
import { homeOf } from "../src/switches";
import { closedPage, endedPage, me, over, ready, whenOver } from "./lib/me";
import { startSponsor } from "./shell/sponsor";
import { place, startLeft } from "./lib/left";
import { missed, move, scrolledTo, startUpdates, whole } from "./lib/update";
import { startStopped, stopped } from "./lib/stopped";
import { startTray } from "./components/tick";
import { startPageLeft } from "./shell/left";
// from the start, not only on the pages that show it: a login takes the list to the account
import "./lib/follow";

type Days = Record<string, DayMeta>;

const rail = document.querySelector<HTMLElement>(".rail")!, menu = document.getElementById("menu")!;
// ---------------------------------------------------------------- pages by address

/** Is there a page at this address, for whoever is asking? To anyone but an administrator the admin pages are not there. */
const isPage = (path: string, admin: boolean) => (admin || !inAdmin()) && !!matchRoute(routes.map(([pattern, page]) => ({ pattern, page })), path);
/** The pages for sponsors. */
const BARE = /^\/sponsor(\/|$)/;
/** The admin pages: another list in the rail, and nobody but an administrator. */
const inAdmin = () => /^\/admin(\/|$)/.test(stripBase(location.pathname, BASE));

function startPages() {
  useRouter(startRouter({
    outlet: app,
    // the page and the footer under it scroll together
    scroller: document.getElementById("scroll")!,
    panel: document.querySelector<HTMLElement>(".panel")!,
    routes,
    // a new version of the site is up: the next page brings it (lib/update.ts)
    whole,
    startAt: scrolledTo(),
    notFound: () => { document.documentElement.removeAttribute("data-bare"); lostPage(); },
    // the message where the page would be, with a way to try again; a page file can export its own error()
    onError: async (e, ctx) => {
      // a read refused because the day's uses are used up: the note that says so is on screen and stays
      if (over.peek()) return;
      if (e instanceof ChunkError && (await missed() || ctx.signal.aborted)) return;
      app.innerHTML = `<p class="err">Could not load the data: ${esc(e instanceof Error ? e.message : e)}</p><p><a href="${esc(location.pathname + location.search)}">Try again</a></p>`;
    },
    before: (ctx) => {
      hideTip();
      over.value = null;
      if (ctx.path.split("?")[0] === "/trends") {
        // Keyword trends lives on in Explore: its Compare view, over all terms
        const to = new URLSearchParams([["scope", "all"], ["view", "compare"], ...new URLSearchParams(location.search).getAll("t").map((t) => ["t", t] as [string, string])]);
        setQuery(to, "/terms");
      }
      const p = stripBase(location.pathname, BASE);
      place.value = p;
      // the pages for sponsors stand alone, without the rail (index.html says so before the first paint)
      document.documentElement.toggleAttribute("data-bare", BARE.test(p));
      document.querySelectorAll(".nav a").forEach((a) => a.toggleAttribute("aria-current", stripBase((a as HTMLAnchorElement).pathname, BASE) === (p.startsWith("/day/") ? "/stats" : p.startsWith("/method/") ? "/method" : p.startsWith("/admin/mail/") ? "/admin/mail" : p === "/wins/new" ? "/wins" : p === "/dev" ? "/devs" : p === "/item" || p === "/sites" || p === "/compare" || p === "/store" ? "/items" : p)));
      rail.classList.remove("open");
      menu.setAttribute("aria-expanded", "false");
    },
    // The app lives under /app: pages write their addresses from its root ("/terms") and the router puts /app in front.
    base: BASE,
    // Every page is drawn here; only files, the data API, the MCP endpoint, the icons and the blog go to the server.
    serverPaths: /^\/(api|data|mcp|icon|blog|legal|pricing)(\/|$)/,
    // the files a page reads come from its own reads(), fetched with its code when a link to it is pointed at
    // While uses are limited, a file whose reading is a use waits for the page itself: pointing at a link must not use one up.
    load: (url) => (me.peek().login === "on" && useAt(new Request(url), new URL(url, location.origin)) ? Promise.resolve() : data.load(url, { signal: null })),
    // closed without a login: the login where the page would be
    guard: async (ctx) => {
      await ready;
      const { user } = me.peek();
      document.documentElement.toggleAttribute("data-admin", inAdmin() && !!user?.admin);
      // for the next load, whose first paint comes before the answer (index.html); on nobody else's device
      kept.set("admin", user?.admin ? "1" : null);
      // before a login is asked for: an address of nothing has nothing to log in to. The admin pages are like any that does not exist: nothing says that there is an admin
      if (!isPage(stripBase(location.pathname, BASE), !!user?.admin)) return () => notFound();
      // the first page is stopped: on to the one the Worker leads to
      if (stripBase(location.pathname, BASE) === "/" && stopped("today")) return () => { location.replace(BASE + homeOf(me.peek().off!)); };
      const closed = inAdmin() ? null : closedPage(stripBase(location.pathname, BASE));
      if (closed) return closed === "login" ? loginInstead(ctx) : closedNote;
      // nothing on it is left to somebody whose trial is over: said at once, not after they filled something in
      const ended = inAdmin() ? null : endedPage(stripBase(location.pathname, BASE));
      if (ended) return () => endedNote(ended);
      if (inAdmin()) void readWaiting();
    },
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
  // a group's heading folds it away, all but the open page (app.css); what is folded is kept on this device
  const heads = [...document.querySelectorAll<HTMLButtonElement>("#nav h2 button")];
  const group = (b: HTMLButtonElement) => b.parentElement!.id.slice("nav-".length);
  const shut = () => new Set((root.dataset.shut ?? "").split(" ").filter(Boolean));
  const say = () => heads.forEach((b) => b.setAttribute("aria-expanded", String(!shut().has(group(b)))));
  heads.forEach((b) => {
    b.onclick = () => {
      const s = shut(), g = group(b);
      if (!s.delete(g)) s.add(g);
      root.dataset.shut = [...s].join(" ");
      kept.set("navshut", root.dataset.shut || null);
      say();
    };
  });
  say();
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

/** The number of terms of the latest scan, next to Explore in the rail. (The foot of the rail is kept for a sponsor: #railad.) */
ready.then(() => load<Days>("/data/index/days.json", { signal: null })).then((days) => {
  const latest = Object.keys(days).sort().pop();
  const n = document.getElementById("nterms");
  if (latest && n) n.textContent = days[latest].checked ? String(days[latest].checked) : "";
}).catch(() => { /* the page itself reports a data error */ });

/** The account learns which language its owner reads: at the first visit after a login, and when it is changed by hand. Mails go by it. */
ready.then(async ({ user }) => {
  if (!user || (user.lang && !kept.get("langNew"))) return;
  if (user.lang !== lang) await send("/api/account/lang", { lang });
  kept.set("langNew", null);
}).catch(() => { /* the next visit tells it */ });

bindLangButton(document.getElementById("lang")!);
startI18n();
void startStopped();
startSelectMenus(app, { chevron: ic("down"), check: ic("check") });
startKeyboard({
  go: move,
  load: (url) => load(url, { signal: null }),
  // what was typed, as a search: the idea checked now, or extensions by name
  palette: (raw) => (raw ? [
    ...(stopped("check") ? [] : [{ group: "Search", label: "Check the idea", tail: raw, run: () => move(`/check?t=${q(raw)}`) }]),
    ...(stopped("sites") || !hostIn(raw) ? [] : [{ group: "Search", label: "Extensions made for", tail: hostIn(raw)!, run: () => move(`/sites?s=${q(hostIn(raw)!)}`) }]),
    ...(stopped("search") ? [] : [{ group: "Search", label: "Search extensions for", tail: raw, run: () => move(`/items?q=${q(raw)}`) }]),
  ] : []),
  terms: () => !stopped("term"),
});
startInstall();
startAccount(document.getElementById("acct")!, document.querySelector<HTMLElement>(".footlinks")!);
startAdmin(document.getElementById("anav")!);
startSponsor(document.getElementById("railad")!);
whenOver(overNote);
startLeft();
startPageLeft(document.getElementById("left")!);
ready.then(() => startTray(document.querySelector<HTMLElement>(".panel")!));
startPages();
startUpdates();
