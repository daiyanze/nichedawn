/**
 * The keyboard side of the app: the command palette (Cmd/Ctrl+K, or the Search row of the rail) and the
 * single-key shortcuts. Nothing here draws a page; it only gets you to one.
 *
 *   Cmd/Ctrl+K  the palette: every page, the theme and language switches, every checked term
 *   /           the search box of the page, or the palette where the page has none
 *   g then a letter  a page (the letters show beside the rail's rows while g is held in mind)
 *   j / k       down and up the rows of the page's first table; Enter or o opens the row
 */
import { createPalette, filterRanked, modLabel, rowWalker, startKeys, type PaletteItem } from "../../lean";
import { chooseLang, lang } from "./i18n";
import { zh } from "./zh";

type Deps = { go: (href: string) => void; load: <T>(url: string) => Promise<T>; palette?: (query: string) => PaletteItem[]; /** may a term be opened now */ terms: () => boolean };

export function startKeyboard({ go, load, palette: extra, terms: open }: Deps) {
  const app = document.getElementById("app")!, rail = document.querySelector<HTMLElement>(".rail")!;
  const pages = [...document.querySelectorAll<HTMLAnchorElement>(".nav a")].map((a) => ({
    label: (a.dataset.name ?? "").trim(), href: a.getAttribute("href")!, key: a.dataset.k ?? "",
  }));
  let terms: string[] = [];

  const base = (): PaletteItem[] => {
    const dark = document.documentElement.dataset.theme === "dark";
    return [
      ...pages.map((p) => ({ group: "Pages", label: p.label, hint: p.key ? `G ${p.key.toUpperCase()}` : "", run: () => go(p.href) })),
      { group: "Actions", label: dark ? "Switch to light theme" : "Switch to dark theme", run: () => document.getElementById("theme")!.click() },
      // offered while the rail offers it (install.ts): not in the installed app, not once turned off
      ...(document.getElementById("install")?.hidden === false ? [{ group: "Actions", label: "Install app", run: () => document.getElementById("install")!.click() }] : []),
      {
        group: "Actions", label: lang === "zh" ? "English" : "中文", data: true, run: () => {
          chooseLang(lang === "zh" ? "en" : "zh");
          location.reload();
        },
      },
    ];
  };
  /** In 中文 a label matches by its Chinese words too (not data such as term names). */
  const names = (it: PaletteItem) => (!it.data && lang === "zh" ? [it.label, zh(it.label) ?? ""] : [it.label]);

  const palette = createPalette({
    placeholder: "Go to a page, a term or an extension",
    home: app,
    items: (raw) => {
      if (!raw) return base();
      const t = filterRanked((open() ? terms : []).map((term) => ({ group: "Terms", label: term, data: true, run: () => go(`/term?t=${encodeURIComponent(term)}`) })), raw, names);
      return [
        ...filterRanked(base(), raw, names), ...t.slice(0, 12),
        // what the app offers for any text: check it, search the extensions (app.ts)
        ...(extra?.(raw) ?? []),
      ];
    },
    // the terms are asked for on first use and kept: the palette opens at once and gains them a moment later
    onOpen: () => {
      if (!terms.length && open()) load<string[]>("/api/names").then((names) => { terms = names; if (palette.query()) palette.redraw(); }).catch(() => { /* pages and actions still work */ });
    },
  });

  const btn = document.getElementById("palbtn");
  if (btn) {
    btn.querySelector("kbd")!.textContent = modLabel("k");
    btn.onclick = palette.open;
  }

  const rows = rowWalker(() => app);
  startKeys({
    mod: { k: palette.toggle },
    paused: palette.isOpen,
    go: Object.fromEntries(pages.filter((p) => p.key).map((p) => [p.key, () => go(p.href)])),
    onGo: (on) => rail.classList.toggle("gkeys", on),
    keys: {
      "/": () => {
        const box = [...app.querySelectorAll<HTMLInputElement>("input[type=search]")].find((i) => i.offsetParent !== null);
        if (box) { box.focus(); box.select(); } else palette.open();
      },
      j: rows.next,
      k: rows.prev,
      o: rows.open,
      // only when the keys are on the page itself: Enter on a focused button or link keeps its own meaning
      Enter: () => (document.activeElement === app || document.activeElement === document.body) && rows.open(),
    },
  });
}
