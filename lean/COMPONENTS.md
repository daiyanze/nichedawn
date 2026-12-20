# Using other people's components with lean

lean never owns the DOM: a page writes HTML into the outlet and is done. So any component that does not need
React or Vue works as it is: Web Components, and plain JavaScript widgets that take an element.
The pattern is always the same:

1. Draw the page's HTML, with an empty element (or the custom element) where the widget goes.
2. Start the widget on that element.
3. Hand its changes to a signal; let `mount()` or `effect()` show them.
4. `onCleanup(() => widget.destroy())`, so it is taken down when the page is left.

Everything below was run in headless Chrome against lean (2026-12-20): Web Awesome 3.16, SortableJS 1.15,
Tiptap 3.35.

## Web Components (Web Awesome, Shoelace, any custom element)

Import the components you use; they register themselves. Read and write them as properties, listen for their events.

```ts
import "@awesome.me/webawesome/dist/components/switch/switch.js";
import "@awesome.me/webawesome/dist/components/dialog/dialog.js";
// and the theme once, in index.html: <link rel="stylesheet" href=".../webawesome/dist/styles/webawesome.css">

const dark = signal(false);   // outside the page: kept while moving between pages

["/settings", () => {
  app.innerHTML = `<wa-switch id="sw">Dark</wa-switch><p id="state"></p>
<wa-dialog id="dlg" label="Hello">Inside a dialog</wa-dialog><button id="open">Open</button>`;
  const sw = app.querySelector<any>("#sw")!;
  sw.addEventListener("change", () => (dark.value = sw.checked));
  effect(() => { sw.checked = dark.value; });
  mount(app.querySelector("#state")!, () => html`Dark is ${dark.value ? "on" : "off"}`);
  app.querySelector("#open")!.addEventListener("click", () => (app.querySelector<any>("#dlg").open = true));
}],
```

Web Awesome also has date pickers, color pickers, tabs, trees, tooltips and more; the same four steps apply.

## A widget that takes an element (SortableJS for drag and drop)

```ts
import Sortable from "sortablejs";

const order = signal(["Apples", "Bread", "Cheese"]);

["/", () => {
  app.innerHTML = `<ul id="list"></ul><p id="order"></p>`;
  const list = app.querySelector<HTMLElement>("#list")!;
  list.innerHTML = order.peek().map((x) => `<li>${x}</li>`).join("");
  const s = Sortable.create(list, { onEnd: () => (order.value = [...list.children].map((li) => li.textContent!)) });
  onCleanup(() => s.destroy());
  mount(app.querySelector("#order")!, () => html`Order: ${order.value.join(", ")}`);
}],
```

Do not `mount()` over the element the widget manages: the widget owns its children. Draw it once, let the
widget change it, and keep the signal as the record.

## A rich text editor (Tiptap)

```ts
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

["/editor", () => {
  app.innerHTML = `<div id="ed"></div><p id="len"></p>`;
  const text = signal("");
  const ed = new Editor({
    element: app.querySelector("#ed")!, extensions: [StarterKit], content: "<p>Hello</p>",
    onUpdate: ({ editor }) => (text.value = editor.getText()),
  });
  text.value = ed.getText();
  mount(app.querySelector("#len")!, () => html`${text.value.length} characters`);
  onCleanup(() => ed.destroy());
}],
```

## Choosing

- Prefer Web Components: they style with CSS variables, work in any page, and need no glue.
- A plain widget is fine when it has a `destroy()` (or similar) for `onCleanup`.
- A component that exists only for React (most of shadcn/ui, MUI) is a sign the project wants React.
- Each library is a dependency to keep up to date: take one only for what would take more than an afternoon to write.
