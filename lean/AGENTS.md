# Writing code with lean: the rules

Read this before writing or changing code that uses lean. lean is this repository's own small framework, so no
model has seen it before: what looks right from React, Preact or Solid is often wrong here. README.md explains
the parts; this page is the short list of what to write, what not to write, and why.

When lean is used wrongly it says so: errors and console messages start with `lean:`, name the mistake and say
the fix. Do what the message says.

## JSX

lean's JSX makes real DOM nodes, once. Nothing is diffed and a component never runs again.

```tsx
// a component: a function of props, run once, returning JSX
const Row = ({ x }: { x: Item }) => (
  <tr class={{ gone: x.gone }}>
    <td><a href={`/item?id=${x.id}`}>{x.name}</a></td>
    <td class="n">{fmt(x.users)}</td>
  </tr>
);

// what changes is a function (or a signal), and only that part redraws
const rows = signal<Item[]>([]);
<table>
  <thead><tr><th>name</th><th class="n">users</th></tr></thead>
  <tbody>{() => rows.value.map((x) => <Row x={x} />)}</tbody>
</table>
<button disabled={() => busy.value} onClick={save}>Save</button>
```

- **HTML names**: `class` (a string, `{ a: true }` or a list), `for`, `tabindex`, `colspan`, `aria-*`, `data-*`.
  Never `className` or `htmlFor`.
- **`aria-*` with true or false** is written out ("true", "false"), not left out: style `[aria-invalid=true]`, not
  `[aria-invalid]`. Other attributes: true is an empty one, false leaves it out.
- **Listeners**: `onClick`, `onKeyDown`, `onInput`, `onPointerMove`. A lower-case `onclick` sets an attribute and
  nothing listens.
- **Tables**: write `<tbody>` yourself. JSX does not add it as HTML does, and row keys, styles and tests look for
  `tbody tr`.
- **Something that changes**: give a function, `{() => n.value}` or `hidden={() => !open.value}`. A plain
  `{n.value}` is read once, when the component runs, and never again.
- **Components cannot await.** Load data in the page (`await load(...)` before `show(...)`), then pass it in as a
  prop. For data that arrives later, keep it in a signal and give a function.
- **Children** are text, numbers, nodes or lists of them; `null`, `false` and `undefined` draw nothing. A plain
  object is not a child: show one of its fields, or a component.
- **Trusted HTML strings** (a chart drawn as an SVG string, a cell made by older string code): `<Html html={s} />`
  or `raw(s)`. Never for text a user or a store page wrote: text children are escaped for you, HTML strings are not.
- **`<select value={v}>`** works (the value is set once the options are in). An `<option value>` is an attribute.
- **Text next to text** becomes one text node (`{n} users` reads as "3 users"), so the Chinese word table can
  find whole phrases. Keep a sentence in one element; do not split it across components.
- **SVG** tags work as they are, with their SVG attribute names (`viewBox`, `stroke-width`). The names HTML has too
  take a prefix inside a drawing: `<svg:a>`, `<svg:title>`, `<svg:style>`. A chart drawn as a string goes through `<Html>`.
- **Code still built from strings** can take a JSX part through `toHtml(<Chip ... />)`; listeners and live parts
  do not come along.

## Lists whose rows stay

`{() => rows.value.map(...)}` makes the whole list again at every change. That is fine for a list that only shows
something. Use `<For>` when a row holds a field, focus, a menu or a player, or when the list is long and changes often:

```tsx
<tbody>
  <For each={rows} key={(r) => r.id}>
    {(r, i) => <tr><td>{() => i.value + 1}</td><td>{() => r.value.name}</td></tr>}
  </For>
</tbody>
```

- `r` and `i` are **signals**, because the item and its place can change while the row stays: read them in a function,
  `{() => r.value.name}`. `{r.value.name}` is read once and goes stale. The id (the key) never changes, so once is right.
- `each` is a signal of a list or a function, `each={() => rows.value.filter(...)}`, not a plain array that changes.
- `key` belongs on `<For>` and is a function. A `key` on a tag does nothing.
- Change the list by writing a new one (`rows.value = rows.value.map(...)`): `rows.value.push(x)` tells nobody.
- One of many (the open row, the picked row): `const isOpen = selector(openId)` outside the list, `class={() => ({ on: isOpen(id) })}`
  in the row. Then two rows redraw, not all.

## Errors in one part

`<Catch fallback={(e, retry) => <p>No chart <button onClick={retry}>Try again</button></p>}>{() => <Chart />}</Catch>`: the child is a
**function**. It catches errors while the part is drawn and later in its effects and live parts, not in event handlers
or after an await.

## Shared values, dialogs, things not here yet

```tsx
const Theme = context(signal("light"));                       // one for the whole app: a signal in a module is simpler
<Theme value={theme}>{() => <Page />}</Theme>                  // the child is a function
const Card = () => { const theme = Theme.use(); return <p class={() => theme.value}>...</p>; };

{() => open.value && <Portal>{() => <Dialog />}</Portal>}      // drawn in the body, gone when open is false
<Wait for={load("/data/x.json")} fallback={<p>Loading...</p>}>{(x) => <Chart data={x} />}</Wait>
```

- `use()` goes in the component's body. In a handler or a computed it finds nothing and gives the default.
- Focus something in a `<Portal>` or a new part with `onMount`: in the body of the component it is not in the document yet.
- A page still loads its main data before `show(...)`. `<Wait>` is for a part that may come later.

## HTML from the server

`renderToString(() => <Page data={d} />)` (server.ts, in a Worker or the build) writes HTML; `hydrate(el, () => <Page data={d} />)`
in the browser takes it over. For components used both ways:

- Do not touch `document`, `window` or an element in the body of the component. Take elements with `ref` and use them in
  `effect`, `onMount` or a handler: those run once the elements are there, and not on the server.
- JSX is not an element there: no `(<p />) as HTMLElement` followed by calls on it.
- Both sides need the same data: `dataTag(id, data)` on the server, `readData(id)` in the browser. Nothing from the clock,
  the language or `Math.random()` in the first drawing.

- `renderToStream(() => <Page />, { before, after })` sends all up to a `<Wait>` at once and the rest when its promise is there. In the
  browser give `<Wait for>` the value itself (from `readData`), not a promise.

## Signals and effects

```ts
const n = signal(0), double = computed(() => n.value * 2);
effect(() => { label.textContent = String(double.value); }); // runs now, and after every change of n
batch(() => { a.value = 1; b.value = 2; });                    // effects run once, after both
n.peek();                                                       // read without depending on it
```

- Effects run **at once**, before the write that changed what they read returns (outside `batch`), each once however
  many of the things it read changed. A computed is worked out when read, so keep side effects out of it.
- An effect that writes a signal it also reads runs again until nothing changes; one that never settles is stopped with
  an error. Read that signal with `.peek()`.
- What an effect makes (an inner effect, `onCleanup`) ends when the effect runs again.
- `onMount(fn)` runs once the part is in the document: measure, focus, scroll there, not in the component's body.
- Effects, live parts and `onCleanup(fn)` made while a page draws stop when the page is left. Work that
  outlives the page (a timer, a listener on `document` or `window`) goes through `onCleanup` or `listen()`.
- `bindValue(input, sig)` keeps a form control and a signal in step both ways; everything else is one way.

## Pages, data and links

- One file per address under the pages folder; `export default` the page function. `[name].ts` takes a part of
  the address (`params.name`), `_name.ts` is not a page. Run `bun run routes` (the build does it too) after adding,
  renaming or removing a page.
- A page may export `reads()` (files to fetch early when a link to it is pointed at), `loading()` and `error()`.
- Read data with the app's `load()` or `request()`: they carry the page's abort signal, so a page left half way
  stops reading. Code that is not a page (sidebar, palette) passes `{ signal: null }`.
- Links are plain `<a href="/x">`: the router takes every link to the app. Move in code with `go(href)`. A change
  of view on the same page (a filter, a tab) is written with `setQuery({ view: v })` or
  `setParam("m", null)` (url.ts), not `go` and not `history.replaceState` by hand: they keep the hash and the
  history entry's state.
- A menu, picker or small box that a button opens: `popover({ button, panel })`, or `dropdown(...)` for a menu of
  buttons (ui/popover.ts). Do not write the outside-press, Escape and focus code again.
- A select in your own markup: `createSelect({ id, items, value })` (headless/select.ts), then spread its sets, `<button {...s.trigger}>`, `<div {...s.option(x)}>`.
  Call it in the component's body. A set brings its own `ref`, `onKeyDown` and `onClick`: one of yours on the same element replaces it and
  breaks the select, so put yours on an element around it. Style by `data-state`, `data-active`, `data-side`; a new look is a new file of
  variables in headless/themes/, not a rule in select.css. On touch the system's own `<select>` is often the better one.
- `createLoader({ maxAge })` reads a file again once its answer is older than that; the site's `load()` uses ten minutes.
- A page that finds its address names nothing calls `notFound()`.

## Sending and saving

```tsx
const rename = action((name: string) => send("/api/account/name", { name }, { clears: ["/api/account"] }), { done: () => toast("Saved") });

<form ref={(f) => handleSubmit(f, (v) => rename.run(String(v.name)))}>
  <label for="name">Name</label><input id="name" name="name" required maxlength="60" />
  <button class="primary" disabled={() => rename.busy.value}>Save</button>
  {() => rename.error.value && <p class="ferr" role="alert">{rename.error.value}</p>}
</form>
```

- Every change on the server is an `action()` (send.ts) around the app's `send()`: no `fetch` with a method, no hand-kept `busy`
  or error variable, no try around `run`. It never throws: a failure is in `error`, and `run()` gives undefined.
- `clears` names the addresses whose kept answers the change made old. Then `load()` them again, or set the signal the page draws from.
- A failed answer is an `HttpError` with `status` and `body`, from `load()` too: `e instanceof HttpError && e.status === 404`.
- The server says what went wrong as `{ "error": "words a person can read" }`; that text is what `error` holds.
- A form's own checks (required, type=email, rules) are handleSubmit's; what the server says goes in `error`.

## While developing

`bun run dev:web` serves the app with your changes shown as you save (scripts/dev.ts). When something redraws too often or not at
all, run `leanTrace()` in the console there: each write lists the parts that ran for it, with file and line of code.

## Tests

- `bun test`. DOM tests run in happy-dom: `GlobalRegistrator.register(...)` first, then `await import(...)` the
  code under test (see lean/test/*.test.ts). happy-dom has no layout (`offsetParent`, sizes) and no `SVGAElement`.
- `bun lean/test/chrome.ts` runs lean/test/dom again in a real Chrome, plus lean/test/chrome/: focus, carets, input
  methods. Run it after changing jsx-runtime, list, render or server.
- The root tsconfig has no DOM types: a test of pure logic must not import a `.tsx` file or `lean/index`. Keep
  logic that needs testing in plain `.ts` files with no DOM (lib/, tableview.ts, days.ts).

## CSS

- Before adding a class name, search the whole repository for it. Short names collide: `.st` (rating stars)
  once shrank the status pills, `.scroll` once pushed tables under the footer.
