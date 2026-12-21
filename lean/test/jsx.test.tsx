/** JSX into real DOM nodes (happy-dom), with live attributes and children. */
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost/" });
const { raw } = await import("../html");
const { scope, signal } = await import("../reactive");
const { cls, Html } = await import("../jsx-runtime");
afterAll(async () => { await GlobalRegistrator.unregister(); });

const outer = (n: Node) => (n as Element).outerHTML;

test("tags, classes, styles, attributes and children", () => {
  const el = (
    <div class={["a", { b: true, c: false }]} style={{ marginTop: 4, "--w": "2px" }} data-k="x" hidden={false} tabindex={0}>
      text {1} {null}{false}<b>bold</b>{["x", "y"]}
    </div>
  );
  expect(outer(el)).toBe(`<div class="a b" style="margin-top: 4px; --w: 2px;" data-k="x" tabindex="0">text 1 <b>bold</b>xy</div>`);
  expect(cls(["a", ["b", { c: 1 }], null])).toBe("a b c");
});

test("text is escaped; trusted HTML goes in as raw() or <Html>", () => {
  expect(outer(<p>{"<i>no</i>"}</p>)).toBe("<p>&lt;i&gt;no&lt;/i&gt;</p>");
  expect(outer(<p>{raw("<i>yes</i>")}<Html html="<b>too</b>" /></p>)).toBe("<p><i>yes</i><b>too</b></p>");
});

test("events, refs and components", () => {
  let clicks = 0, got: HTMLButtonElement | null = null;
  const Btn = (p: { label: string }) => <button type="button" ref={(b) => (got = b)} onClick={() => clicks++}>{p.label}</button>;
  const el = <Btn label="Go" /> as HTMLButtonElement;
  el.click();
  expect([clicks, got === el, el.textContent]).toEqual([1, true, "Go"]);
});

test("a live attribute or child redraws alone when its signal changes", () => {
  const n = signal(0), rows = signal(["a"]);
  let made = 0;
  const Row = (p: { t: string }) => { made++; return <li>{p.t}</li>; };
  const el = (
    <div>
      <p hidden={() => n.value > 0}>none</p>
      <span>{() => n.value}</span>
      <ul>{() => rows.value.map((t) => <Row t={t} />)}</ul>
    </div>
  ) as HTMLElement;
  const p = el.querySelector("p")!, span = el.querySelector("span")!, text = span.firstChild!.nextSibling;
  n.value = 2;
  expect(p.hidden).toBe(true);
  expect(span.textContent).toBe("2");
  expect(span.firstChild!.nextSibling).toBe(text); // the same text node, changed in place
  rows.value = ["a", "b"];
  expect(el.querySelector("ul")!.textContent).toBe("ab");
  expect(made).toBe(3);
  expect(p.isConnected || el.contains(p)).toBe(true); // the rest of the tree is untouched
});

test("a value bound to a field does not move the caret while the same value comes back", () => {
  const v = signal("ab");
  const input = <input value={v} /> as HTMLInputElement;
  input.value = "abc";
  v.value = "abc";
  expect(input.value).toBe("abc");
  v.value = "";
  expect(input.value).toBe("");
});

test("live parts made inside a page stop with it", () => {
  const n = signal(0);
  let el!: HTMLElement;
  const stop = scope(() => { el = <b>{() => n.value}</b> as HTMLElement; });
  n.value = 1;
  stop();
  n.value = 5;
  expect(el.textContent).toBe("1");
});

test("an option keeps the value it was given, even an empty one", () => {
  const sel = <select><option value="">All</option><option value="b" selected>B</option></select> as HTMLSelectElement;
  expect([...sel.options].map((o) => o.value)).toEqual(["", "b"]);
  expect(sel.value).toBe("b");
});

test("text beside text is one text node, so a phrase is read whole", () => {
  const n = 3, day = "2026-12-21";
  const p = <p>{n} users on {day}<b>!</b>{"a"}{"b"}</p> as HTMLElement;
  expect([...p.childNodes].map((c) => c.nodeType === 3 ? c.nodeValue : "<b>")).toEqual(["3 users on 2026-12-21", "<b>", "ab"]);
});

test("a select's value picks among the options given after it", () => {
  const v = signal("b");
  const sel = <select value={v}><option value="a">A</option><option value="b">B</option></select> as HTMLSelectElement;
  expect(sel.value).toBe("b");
  v.value = "a";
  expect(sel.value).toBe("a");
  expect((<select value="b"><option value="a">A</option><option value="b">B</option></select> as HTMLSelectElement).value).toBe("b");
});
