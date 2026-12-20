/**
 * The smallest whole app on lean: a few pages, data from JSON, a filter kept in the address, a form with checks,
 * the palette, shortcuts and the theme.
 * Copy this folder to start a new project; `bun lean/starter/serve.ts` runs it at http://localhost:3000.
 */
import { bindTips, computed, createLoader, handleSubmit, mount, signal, syncQuery, createPalette, filterRanked, html, modLabel, rowWalker, startKeys, startRouter, startSelectMenus, themeButton, toast, watchExternal, type PaletteItem } from "../index";

type Item = { id: string; name: string; count: number };

const app = document.getElementById("app")!;
const data = createLoader();
const draw = (markup: unknown) => (app.innerHTML = String(markup));

const router = startRouter({
  outlet: app,
  routes: [
    ["/", async () => {
      const items = await data.load<Item[]>("/data/items.json");
      draw(html`<h1>Home</h1><p>${items.length} items. Press ${modLabel("k")} for the palette, g then i for Items.</p>
<p><svg width="200" height="40">${items.map((it, i) => html`<rect x="${i * 24}" y="${40 - it.count}" width="20" height="${it.count}" data-v="${it.count}" data-l="${it.name}"/>`)}</svg></p>`);
      bindTips(app);
    }],
    ["/items", async () => {
      // the filter form lives in the address bar (syncQuery); the list redraws from signals (mount)
      const items = await data.load<Item[]>("/data/items.json");
      const q = signal(""), sort = signal("name"), big = signal(false);
      const shown = computed(() => items
        .filter((it) => it.name.toLowerCase().includes(q.value.toLowerCase()) && (!big.value || it.count >= 20))
        .sort((a, b) => (sort.value === "count" ? b.count - a.count : a.name.localeCompare(b.name))));
      draw(html`<h1>Items</h1>
<form id="filter"><input type="search" name="q" placeholder="Filter" aria-label="Filter">
<select name="sort" aria-label="Sort"><option value="name">By name</option><option value="count">By count</option></select>
<label><input type="checkbox" name="big"> 20 or more</label></form>
<p id="n"></p><table><tbody id="rows"></tbody></table><p><a href="/new">Add an item</a></p>`);
      syncQuery(app.querySelector("form")!, (v) => { q.value = String(v.q ?? ""); sort.value = String(v.sort || "name"); big.value = v.big === true; });
      mount(app.querySelector("#n")!, () => html`${shown.value.length} of ${items.length}`);
      mount(app.querySelector("#rows")!, () => shown.value.map((it) => html`<tr><td><a href="/item/${it.id}">${it.name}</a></td><td>${it.count}</td></tr>`));
    }],
    ["/new", () => {
      // a form: the browser's own checks (required, min) plus a rule of ours, then a pretend save
      draw(html`<h1>Add an item</h1>
<form id="add"><label>Name <input name="name" required minlength="2"></label>
<label>Count <input name="count" type="number" required min="1"></label>
<button>Save</button></form>`);
      const form = app.querySelector<HTMLFormElement>("#add")!;
      handleSubmit(form, async (v) => {
        await new Promise((r) => setTimeout(r, 300));
        toast(`Saved ${v.name}`);
        router.go("/items");
      }, { name: (v) => (String(v).trim().toLowerCase() === "apples" ? "Apples is already there" : null) });
    }],
    ["/item/:id", async ({ params }) => {
      const it = (await data.load<Item[]>("/data/items.json")).find((x) => x.id === params.id);
      if (!it) throw new Error(`No item ${params.id}`);
      draw(html`<h1>${it.name}</h1><p>Count: ${it.count}</p><button type="button" id="copy">Copy name</button> <a href="https://example.com">An outside link</a>`);
      app.querySelector("#copy")!.addEventListener("click", () => { navigator.clipboard?.writeText(it.name); toast("Copied"); });
    }],
    ["/about", () => draw(html`<h1>About</h1><p>Built on lean.</p>`)],
  ],
  notFound: () => draw(html`<h1>Not found</h1><p><a href="/">Home</a></p>`),
  onError: (e) => draw(html`<p>Could not load this page: ${e}</p>`),
  // mark where we are in the nav
  before: ({ path }) => document.querySelectorAll<HTMLAnchorElement>("nav a").forEach((a) => a.toggleAttribute("aria-current", a.pathname === path.split("?")[0])),
  serverPaths: /^\/(api|data)(\/|$)/,
  prefetch: (url) => (url.pathname.startsWith("/item") || url.pathname === "/" ? ["/data/items.json"] : []),
  load: data.load,
});

const flipTheme = themeButton(document.getElementById("theme"));
const pages = [...document.querySelectorAll<HTMLAnchorElement>("nav a")].map((a) => ({ name: a.textContent!, href: a.pathname, key: a.dataset.k! }));
const palette = createPalette({
  placeholder: "Go to a page",
  home: app,
  items: (q) => {
    const all: PaletteItem[] = [
      ...pages.map((p) => ({ group: "Pages", label: p.name, hint: `G ${p.key.toUpperCase()}`, run: () => router.go(p.href) })),
      { group: "Actions", label: "Switch theme", run: flipTheme },
    ];
    return q ? filterRanked(all, q) : all;
  },
});
document.getElementById("palbtn")!.onclick = palette.open;
const rows = rowWalker(() => app);
startKeys({
  mod: { k: palette.toggle },
  keys: { j: rows.next, k: rows.prev, o: rows.open },
  go: Object.fromEntries(pages.map((p) => [p.key, () => router.go(p.href)])),
  paused: palette.isOpen,
});
startSelectMenus(app);
watchExternal();
