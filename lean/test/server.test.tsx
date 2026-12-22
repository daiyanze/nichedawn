/** renderToString where there is no page at all, as in a Worker. The rest of it is in dom/server.test.tsx. */
import { expect, test } from "bun:test";
import { For } from "../list";
import { effect, signal } from "../reactive";
import { renderToString } from "../server";

test("no document, no window: the HTML is written all the same", () => {
  expect(typeof document).toBe("undefined");
  const rows = signal([{ id: 1, name: "a" }, { id: 2, name: "<b>" }]);
  const Page = () => { effect(() => { document.title = "x"; }); return <ul class={{ list: true }}><For each={rows} key={(r) => r.id}>{(r, i) => <li>{i.value + 1}. {() => r.value.name}</li>}</For></ul>; };
  expect(renderToString(() => <Page />).replace(/<!--.*?-->/g, "")).toBe('<ul class="list"><li>1. a</li><li>2. &lt;b&gt;</li></ul>');
});
