# lean

A few hundred lines of TypeScript that make a folder of static JSON and one `index.html` feel like a native app:
pages change without reloading, data is fetched once and early, Back lands where you were, and the keyboard
works. No dependencies, no build step of its own (any bundler that reads TypeScript; Bun here), no virtual DOM.

Nichedawn runs on it. It is meant to be copied into the next project as it is.

Writing code with it (a person or an agent): read [AGENTS.md](AGENTS.md) first, the short list of what to write and the
mistakes that look right from React. A mistake in use comes back as a message starting with `lean:` that names the fix
([dev.ts](dev.ts)).

## When to use it

Good fit: dashboards, data browsers, docs, internal tools. Few forms, state that lives in the address bar,
data that can be computed ahead of time and served as files.

Poor fit: real-time collaboration, large editors, apps where most of the screen is shared state. Use React,
Svelte or similar there. lean has small signals (`reactive.ts`) and form helpers (`forms.ts`) for the parts of
a page that change in place, but a page is still a function that writes HTML.

Size (minified and gzipped): router and loader 1.7 KB; signals, JSX, `<For>` and `<Catch>` 6.5 KB, `hydrate` 1.3 KB more.
A bundler only keeps the parts a project imports.

## Parts

| File | What it does |
| --- | --- |
| `router.ts` | `startRouter()`: takes in-site link clicks, `pushState`, Back/Forward, keeps the old page until the new one is drawn, a busy line after 150 ms, scroll memory per address, focus to the outlet, prefetch on hover; a page left before it has drawn is cancelled (`ctx.signal`, `pageSignal`) and never lands on the next one; `#part` links land on the part; `whole` leaves a click to the browser when a new version is up, `startAt` is where the first page is scrolled to |
| `routes.ts` | `matchRoute()`: patterns like `/day/:day` or `/day/:day(\\d{4}-\\d\\d-\\d\\d)`; pure, tested |
| `links.ts` | `isAppLink()` (which clicks the router takes; pure, tested), `markExternal()` / `watchExternal()` (outside links get a new tab and `rel`) |
| `data.ts` | `createLoader()`: `load(url)` fetches JSON once and shares it; failures are not cached; `prefetch(urls)`; `createLoader({ signal: pageSignal })` ties each read to the page that asked, `{ signal: null }` for code that is not a page; `maxAge` (ms) reads an answer again once it is older, so a tab left open sees new data |
| `reactive.ts` | `signal()`, `computed()`, `effect()`, `batch()`; `mount(el, render)` redraws a block when what it read changes; `bindValue()` ties a control to a signal; `selector()` for one picked out of many; `onMount()`, and `onCleanup()` when the page or part is left. A change runs each effect once, never on half of it. Effects made by a page stop on their own when it is left |
| `send.ts` | `createSender()` (JSON out, JSON or an `HttpError` back, and forgets the kept answers the change made old), `action()` (one run at a time, with `busy` and `error` as signals) |
| `forms.ts` | `readForm()` / `fillForm()`, `checkForm()` (the browser's own checks plus your rules, messages under each field), `handleSubmit()` (checks, runs, disables the button meanwhile), `syncQuery()` (fields live in the address bar) |
| `markdown.ts`, `docs.ts` | `markdown(text)` gives `{ meta, title, html, toc }`: front matter, headings with ids, lists, tables, code, quotes and GitHub alerts (`> [!TIP]`), everything else escaped. `docs.ts` (build time) turns a folder like `docs/guide/<lang>/01-start.md` into served `.md` files and an `index.json` of pages, with `{{name}}` filled in from the code (an unknown name fails the build); `docHref()` turns `./02-x.md` links into page addresses |
| `jsx-runtime.ts` | JSX into real DOM nodes, no diffing: `class` as a string, object or list, `onClick`-style listeners, `ref`, typed attributes (a typo is a type error); a function or signal as an attribute or child redraws only that part; SVG and MathML; `<Catch>` keeps an error to its part; `<Html html>` / `raw()` for trusted HTML strings |
| `list.ts` | `<For each key>`: only rows that are new, gone or out of order are touched, the rest keep elements, focus and text being typed |
| `server.ts`, `render.ts` | `renderToString()` writes the same components as HTML in a Worker or a build; `hydrate()` takes that HTML over in the browser, with what was typed meanwhile; `render()` draws from scratch; `dataTag()` / `readData()` carry the data |
| `parts.ts` | `context()` (a value for every component below), `<Portal>` (drawn in the body: dialogs, menus), `<Wait for={promise}>` (a fallback until it is there); `renderToStream()` in `server.ts` sends the page up to a `<Wait>` and goes on when its data is in |
| `hot.ts`, `debug.ts` | while developing only, dropped from the built site: a saved page is drawn again without a reload (address, scroll, data and typed text stay; the page's signals start over), and `leanTrace()` in the console says which write made which parts run |
| `pages.ts`, `fsroutes.ts` | pages by file: `pages/day/[day].tsx` is `/day/:day`; `fsroutes.ts` writes the routes module from the folder at build time, `pageRoute()` loads each file when first opened, a page file can export `reads`, `loading`, `error`; `notFound()` from a page draws the app's notFound page |
| `feature.ts` | `lazy(() => import("./page"), "pageFn")` (a page's code is downloaded when first opened or pointed at), `defineFeature({ name, routes, prefetch, palette, go })` and `combine()` (each block of the app registers itself; a route or key claimed twice fails at start-up), per-route `{ page, loading, error }`, `ChunkError` |
| `html.ts` | `esc()`, and `html\`...\`` which escapes every value unless it is `raw()` or another `html` result |
| `ui/palette.ts` | `createPalette()`: Cmd/Ctrl+K box; you give `items(query)`; `rank()` / `filterRanked()` order matches |
| `ui/keys.ts` | `startKeys()`: Cmd/Ctrl+key, single keys (ignored while typing), `g` then a letter; `rowWalker()` for j/k over table rows |
| `url.ts` | `setQuery(params, path?)`, `setParam(name, value)`, `rewrite(href)`: a change of view on the same page written into the address, with no new history entry and the entry's scroll kept |
| `ui/popover.ts` | `popover({ button, panel })`: opens and closes by the button, closes on a press outside and on Escape, `flip` or `fixed` placing, listens to the document only while open; `dropdown()` adds a menu's keys (arrows, Home/End, letters, Tab) |
| `ui/select.ts` | `startSelectMenus()`: every `<select>` under a root becomes the app's own menu; the select stays the source of truth |
| `headless/select.ts` | `createSelect()`: a select's keys, focus and ARIA with no looks. The elements are yours; styles hang on `data-state`, `data-active` and the like. `headless/select.css` is one shape made of variables, `headless/themes/*.css` are sets of values for them; `bun lean/headless/demo.html` shows them. 2.4 KB with `popover.ts`, minified and gzipped |
| `ui/tips.ts` | `bindTips()`: tooltips for any element with `data-v` and `data-l`, on hover and on focus |
| `ui/toast.ts` | `toast("Copied")` |
| `ui/theme.ts` | `themeButton()`: light/dark, saved, else follows the system; `THEME_BOOT` for `<head>` so the first paint is right |
| `lean.css` | looks for all of the above, driven by five `--lean-*` colours (Nichedawn uses its own `web/app.css` instead) |

## A page

```ts
import { createLoader, html, startRouter } from "./lean";

const app = document.getElementById("app")!;
const data = createLoader();

const router = startRouter({
  outlet: app,                                   // where pages are drawn; also the element that scrolls
  // scroller: box,                              // the element that scrolls, when the outlet sits in it with a footer
  routes: [
    ["/", async () => { app.innerHTML = String(html`<h1>Home</h1>`); }],
    ["/item/:id", async ({ params, query }) => {
      const it = await data.load<Item>(`/data/items/${params.id}.json`);
      app.innerHTML = String(html`<h1>${it.name}</h1><p>${query.get("tab") ?? "overview"}</p>`);
    }],
  ],
  notFound: () => { app.textContent = "Not found"; },
  serverPaths: /^\/(api|data)(\/|$)/,           // the server answers these; files (.ext) always go to the server
  base: "/app",                                 // optional: the app lives under this folder; pages still write "/terms"
  prefetch: (url) => url.pathname.startsWith("/item/") ? [`/data/items/${url.pathname.slice(6)}.json`] : [],
  load: data.load,
});
// router.go("/item/42") from code; plain <a href="/item/42"> links just work.
```

## Parts of a page that change in place

```ts
["/items", async () => {
  const items = await data.load<Item[]>("/data/items.json");
  const q = signal("");
  const shown = computed(() => items.filter((it) => it.name.includes(q.value)));
  app.innerHTML = `<form><input type="search" name="q"></form><p id="n"></p><table><tbody id="rows"></tbody></table>`;
  syncQuery(app.querySelector("form")!, (v) => (q.value = String(v.q ?? "")));   // the filter lives in ?q=
  mount(app.querySelector("#n")!, () => html`${shown.value.length} of ${items.length}`);
  mount(app.querySelector("#rows")!, () => shown.value.map((it) => html`<tr><td>${it.name}</td></tr>`));
}],
```

A form with checks:

```ts
handleSubmit(form, async (values) => { await save(values); router.go("/items"); },
  { name: (v) => (taken.has(String(v)) ? "That name is taken" : null) });   // plus required, min, pattern... in the HTML
```

Third-party components (Web Components, drag and drop, rich text): see [COMPONENTS.md](COMPONENTS.md).

## Components in JSX

Write a part of a page as JSX instead of a string: the editor colours and formats it, the type check knows every
attribute, and events go on the element itself.

```tsx
const Head = ({ col }: { col: Col }) => (
  <th class={{ sort: true, n: col.num }} aria-sort={() => (order.value === col.key ? "descending" : "none")}
      onClick={() => resort(col)}>
    {col.label}
  </th>
);
host.replaceChildren(
  <table>
    <thead><tr>{cols.map((c) => <Head col={c} />)}</tr></thead>
    <tbody>{() => rows.value.map((r) => <Row row={r} />)}</tbody>
  </table>,
);
```

Each tag is made once. A component is a plain function called once. Where something changes, give a function
or a signal (`{() => rows.value...}`, `hidden={() => n.value > 0}`): only that attribute or that child is drawn
again when the signal changes, so a field being typed in keeps its focus. Set up once in tsconfig.json:
`"jsx": "react-jsx"`, `"jsxImportSource": "lean"`, and `"paths"` for `lean/jsx-runtime` and `lean/jsx-dev-runtime`
pointing at the two files here; Bun bundles with the same settings. `` html`` `` stays for small strings and SVG charts;
both mix (`<Html html={cell} />`, `toHtml(<Chip />)` for a string). `web/components/datatable.tsx` is the worked example.

Two things differ from React. Text next to text is one text node (`{n} users on {day}` is the single text
"3 users on 2026-12-21", as it would be in HTML), so code that reads a page by its text nodes, such as a phrase
table for another language, sees whole phrases. And a `<table>` built in JSX gets no `<tbody>` it was not given:
write it, as the HTML parser would have added it. A `<select value>` is set after its options are in, so it
picks among them.

## Next to Preact

js-framework-benchmark, 2026-12-22, Preact 11.0, headless Chrome 159 with that benchmark's CPU slowdown, median of 8, on a
4-core cloud machine. Milliseconds from click to paint, and in brackets the JavaScript part of them. The machine is noisy:
differences under about 15% in the first number say nothing. How to run it: [bench/README.md](bench/README.md).

| | lean | Preact, classes tuned by hand | Preact, hooks | Preact, signals |
| --- | --- | --- | --- | --- |
| create 1,000 rows | 91 (22) | 97 (24) | 87 (22) | 97 (30) |
| replace 1,000 rows | 91 (24) | 97 (29) | 98 (29) | 108 (38) |
| change every 10th row | 77 (3) | 80 (9) | 107 (42) | 75 (4) |
| select a row | 15 (2) | 17 (5) | 97 (72) | 28 (9) |
| swap two rows | 102 (3) | 99 (7) | 149 (61) | 105 (11) |
| remove a row | 67 (1) | 60 (3) | 106 (27) | 61 (4) |
| create 10,000 rows | 1,254 (207) | 1,151 (193) | 1,224 (219) | 1,378 (285) |
| append 1,000 rows | 125 (23) | 103 (22) | 118 (31) | 149 (38) |
| clear 1,000 rows | 53 (45) | 53 (43) | 55 (47) | 102 (92) |
| the whole, 1.00 = best at every line | 1.06 (1.01) | 1.05 (1.59) | 1.48 (4.35) | 1.28 (2.16) |
| bundle, gzipped | 6.6 KB | 6.7 KB | 6.3 KB | 9.1 KB |
| memory with 1,000 rows (MB) | 3.0 | 3.5 | 3.3 | 4.9 |
| memory after filling and clearing five times (MB) | 0.9 | 0.8 | 0.8 | 8.9 |

The two lines where lean was behind were run again against the hand-tuned classes, 12 times each: append 1,000 rows 99 to 103, create
10,000 rows 1,148 to 1,129. That is the noise of the machine, not a gap.

"Tuned by hand" has a `shouldComponentUpdate` in its rows; the hooks one is written plainly, without `memo`. lean's is written the
plain way too, with `<For>` and `selector`.

**Agents writing it.** Eight tasks (undo, a list whose rows keep focus, a search box, a table, a two-step form, timers, a comment
tree, a dialog with a shared theme), each written once without running anything, then tested in Chrome; two models, twice each. Right the first
time: lean 31 of 32 with [AGENTS.md](AGENTS.md) to read, Preact 32 of 32 without. The one miss was a forgotten test id. So the tasks were too easy to
say who is better; they do say that not knowing lean from training costs an agent little. lean's files were about 11% shorter.

Not here, and in Preact or its companions: a hot reload that keeps a component's state, streaming that shows a fallback and fills it later (ours
sends in order), a browser extension for debugging, and years of use by many people.

## Pages by file

The simplest way to lay out an app: one file per address under `pages/`, and no route written by hand.

```
pages/index.ts          /
pages/terms.ts          /terms
pages/day/[day].ts      /day/:day         (params.day)
pages/docs/index.ts     /docs
pages/[...rest].ts      everything else, slashes included
pages/_parts.ts         not a page (a name starting with _): code the pages there share
```

```ts
// pages/day/[day].ts
import { notFound, type PageCtx, type ReadsCtx } from "../../lean";
export const reads = ({ params }: ReadsCtx) => [`/data/runs/${params.day}.json`]; // fetched on hover
export const loading = () => <div class="skel"></div>;                           // when it is slow (JSX or a string)
export default async function dayPage({ params }: PageCtx) {
  if (!/^\d{4}-\d\d-\d\d$/.test(params.day)) notFound();
  ...
}
```

`bun lean/fsroutes.ts pages routes.gen.ts` writes the routes (call `writeRoutes()` in the build so it is never
stale), and the app starts with `startRouter({ outlet, routes, notFound, load })`. Fixed names win over `[param]`,
and `[param]` over `[...rest]`, whatever the files sort to. Nichedawn is laid out this way: `web/pages`
(addresses), `web/components` (parts drawn on pages), `web/lib` (no drawing), `web/shell` (around the pages).

## A larger app

Split it into features, one file each, and load each page's code only when it is used:

```ts
// features/settings.ts
export const settings = defineFeature({
  name: "Settings",
  routes: [
    ["/settings", lazy(() => import("./settings-page"), "settingsPage")],
    // a page that waits on the server shows its shape meanwhile, and fails on its own
    ["/settings/billing", { page: lazy(() => import("./billing"), "billingPage"), loading: () => skeleton, error: (e) => showError(e) }],
  ],
  prefetch: (u) => (u.pathname === "/settings" ? ["/data/settings.json"] : undefined),
  palette: (q) => (q ? [] : [{ group: "Settings", label: "Open settings", run: () => router.go("/settings") }]),
  go: { s: () => router.go("/settings") },
});

// app.ts
const app = combine([home, settings, reports]);
const router = startRouter({ outlet, routes: app.routes, prefetch: app.prefetch, load: data.load });
```

Build with code splitting on (Bun: `splitting: true`), so each lazy page becomes its own file. A page whose
file can no longer be downloaded (a deploy happened while the tab was open) fails with `ChunkError`, inside
that page only; its message says to reload.

## Rules that keep it fast

1. **Write the data before the page needs it.** A build step turns the database into small JSON files per page;
   the host caches them. The browser never waits on a query.
2. **One function per page.** It awaits its files, then writes the outlet once. Nothing is cleared first, so the
   old page stays on screen and there is no flash.
3. **State goes in the address.** Filters and tabs live in `?query`; update them with `setQuery()` (url.ts)
   so a reload or a shared link shows the same thing.
4. **The host answers every unknown path with `index.html`.** On Cloudflare:
   `"assets": { "not_found_handling": "single-page-application" }` (see `starter/wrangler.example.jsonc`).

## Starting a new project

```sh
cp -r lean/ ../new-app/lean/
cp lean/starter/{index.html,app.ts} ../new-app/   # then fix the import paths to ./lean
bun lean/starter/serve.ts                          # the starter, from this repository: http://localhost:3000
```

`starter/` is a whole small app: a filter kept in the address bar and drawn from signals, a form with checks,
JSON data, nav highlighting, palette, `g` keys, j/k rows, select menus, toast, tooltips and the theme switch,
in about 100 lines.

## Tests

`bun test lean` runs the pure parts (routes, link rules, loader, html escaping, palette ranking, signals, query values) and, in happy-dom, the router (pages left early, listeners and effects going with their page, `#part` links), JSX, the select menus, the keyboard shortcuts and the `lean:` messages.

`bun lean/test/chrome.ts` runs the tests of `test/dom` again in a real Chrome (`CHROME=path` to name one), with those only a browser can pass: typing, input methods, focus and carets while rows move. Among them are random lists, random graphs of signals and random trees written by the server and taken over, each compared with a fresh drawing.

A listener a page puts on `document` or `window` goes through `listen(target, type, fn)` (ui/dom.ts): it is taken off when the page is left.
`tsc --noEmit -p lean` type-checks the kit and the starter.
