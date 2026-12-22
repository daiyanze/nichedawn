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
- **SVG** is not made with JSX here: draw it as a string and pass it through `<Html>`.
- **Code still built from strings** can take a JSX part through `toHtml(<Chip ... />)`; listeners and live parts
  do not come along.

## Signals and effects

```ts
const n = signal(0), double = computed(() => n.value * 2);
effect(() => { label.textContent = String(double.value); }); // runs now, and after every change of n
batch(() => { a.value = 1; b.value = 2; });                    // effects run once, after both
n.peek();                                                       // read without depending on it
```

- Effects run **at once**, inside the write that changed what they read (outside `batch`).
- An effect must not write a signal it also reads: it starts itself again without end. Read it with `.peek()`.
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
  of view on the same page (a filter, a tab) is written with `history.replaceState`, not `go`.
- A page that finds its address names nothing calls `notFound()`.

## Tests

- `bun test`. DOM tests run in happy-dom: `GlobalRegistrator.register(...)` first, then `await import(...)` the
  code under test (see lean/test/*.test.ts). happy-dom has no layout (`offsetParent`, sizes) and no `SVGAElement`.
- The root tsconfig has no DOM types: a test of pure logic must not import a `.tsx` file or `lean/index`. Keep
  logic that needs testing in plain `.ts` files with no DOM (lib/, tableview.ts, days.ts).

## CSS

- Before adding a class name, search the whole repository for it. Short names collide: `.st` (rating stars)
  once shrank the status pills, `.scroll` once pushed tables under the footer.
