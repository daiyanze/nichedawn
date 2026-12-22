/** The corners of JSX: SVG, form fields, <Catch>, onMount, cleaning up. In happy-dom and in Chrome (lean/test/chrome.ts). */
import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register({ url: "http://localhost/" });
const { Catch, effect, For, onCleanup, onMount, raw, render, signal } = await import("../../index");
const { jsx } = await import("../../jsx-runtime");
afterAll(async () => { await GlobalRegistrator.unregister(); });

const box = () => { const b = document.createElement("div"); document.body.append(b); return b; };
const quiet = (fn: () => unknown) => { const was = console.error, said: string[] = []; console.error = (m: unknown) => { said.push(String(m)); }; try { fn(); } finally { console.error = was; } return said; };

test("svg tags are svg elements, html inside foreignObject is html, live parts work in both", () => {
  const b = box(), r = signal(4), on = signal(false);
  render(b, () => (
    <svg viewBox="0 0 10 10" class="c">
      <svg:title>Users</svg:title>
      <g>{() => on.value ? <circle r={() => r.value} stroke-width={2} /> : null}</g>
      <svg:a href="/x"><text x={1}>t</text></svg:a>
      <foreignObject><div>html</div></foreignObject>
    </svg>
  ));
  const SVG = "http://www.w3.org/2000/svg", svg = b.firstElementChild!;
  on.value = true;
  r.value = 5;
  expect(svg.namespaceURI).toBe(SVG);
  expect(svg.getAttribute("viewBox")).toBe("0 0 10 10");
  const c = svg.querySelector("circle")!;
  expect([c.namespaceURI, c.getAttribute("r"), c.getAttribute("stroke-width")]).toEqual([SVG, "5", "2"]);
  expect([...svg.children].map((x) => x.localName)).toEqual(["title", "g", "a", "foreignObject"]);
  expect(svg.children[2].namespaceURI).toBe(SVG);
  expect(svg.querySelector("div")!.namespaceURI).toBe("http://www.w3.org/1999/xhtml");
});

test("an html <a> in a drawing is pointed out", () => {
  expect(quiet(() => <svg><a href="/x">x</a></svg>)[0]).toContain("Write <svg:a>");
});

test("fields: min and max before value, a cleared value, several picked, indeterminate", () => {
  const v = signal<string | null>("150"), picked = signal(["a", "c"]), half = signal(true);
  const range = <input value="150" type="range" min="100" max="200" /> as HTMLInputElement;
  expect(range.value).toBe("150");
  const text = <input value={v} /> as HTMLInputElement;
  v.value = null;
  expect(text.value).toBe("");
  const sel = <select multiple value={picked}><option value="a">A</option><option value="b">B</option><option value="c">C</option></select> as HTMLSelectElement;
  const on = () => [...sel.options].filter((o) => o.selected).map((o) => o.value);
  expect(on()).toEqual(["a", "c"]);
  picked.value = ["b"];
  expect(on()).toEqual(["b"]);
  const box = <input type="checkbox" indeterminate={half} checked={false} /> as HTMLInputElement;
  expect(box.indeterminate).toBe(true);
  half.value = false;
  expect(box.indeterminate).toBe(false);
});

test("a select keeps its value when its options are drawn again or arrive late", () => {
  const opts = signal<string[]>([]), v = signal("b");
  const one = <select value={v}>{() => opts.value.map((o) => <option value={o}>{o}</option>)}</select> as HTMLSelectElement;
  const two = <select value={v}><optgroup label="g"><For each={opts}>{(o) => <option value={o.value}>{o.value}</option>}</For></optgroup></select> as HTMLSelectElement;
  opts.value = ["a", "b"];
  expect([one.value, two.value]).toEqual(["b", "b"]);
  opts.value = ["c", "b", "a"];
  expect([one.value, two.value]).toEqual(["b", "b"]);
});

test("aria says false, capture listens on the way down, custom elements get objects", () => {
  const order: string[] = [], pressed = signal(false);
  const el = <div onClickCapture={() => order.push("down")} onClick={() => order.push("up")}><button type="button" aria-pressed={() => pressed.value} onClick={() => order.push("at")}>x</button></div> as HTMLElement;
  document.body.append(el);
  const b = el.firstElementChild as HTMLElement;
  expect(b.getAttribute("aria-pressed")).toBe("false");
  b.click();
  expect(order).toEqual(["down", "at", "up"]);
  const data = { a: 1 }, x = <x-chart data={data} kind="bar" /> as HTMLElement & { data: unknown };
  expect([x.data === data, x.getAttribute("kind")]).toEqual([true, "bar"]);
});

test("a key on a tag points to <For>", () => {
  // the type check refuses it as well
  expect(quiet(() => { jsx("li", { children: "x" }, 1); })[0]).toContain("<For each=");
});

test("a live part goes between text, nothing, elements and lists, and back", () => {
  const v = signal<unknown>("a"), b = box();
  render(b, () => <p>({() => v.value as string})</p>);
  const seen: string[] = [];
  for (const x of ["b", null, <i>c</i>, ["d", <b>e</b>], 0, "", [], raw("<u>f</u>"), false, "g"]) { v.value = x; seen.push((b.firstChild as HTMLElement).innerHTML.replace(/<!---->/g, "")); }
  expect(seen).toEqual(["(b)", "()", "(<i>c</i>)", "(d<b>e</b>)", "(0)", "()", "()", "(<u>f</u>)", "()", "(g)"]);
});

test("live parts in live parts end with the fill that made them", () => {
  const a = signal(0), n = signal(0), b = box();
  let runs = 0, gone = 0;
  const stop = render(b, () => <p>{() => { void a.value; onCleanup(() => gone++); return <i>{() => { runs++; return n.value; }}</i>; }}</p>);
  a.value = 1; a.value = 2;
  runs = 0;
  n.value = 1;
  expect([runs, gone]).toEqual([1, 2]);
  stop();
  n.value = 2;
  expect([runs, gone, b.textContent]).toEqual([1, 3, "1"]);
});

test("<Catch>: an error while drawing, one later on, trying again, and the rest of the page goes on", () => {
  const n = signal(0), b = box();
  let broken = true, again = () => {};
  const Part = () => { if (broken) throw new Error("first"); return <i>{() => { if (n.value === 2) throw new Error("later"); return `n${n.value}`; }}</i>; };
  render(b, () => <div><Catch fallback={(e, retry) => { again = retry; return <u>{(e as Error).message}</u>; }}>{() => <Part />}</Catch><b>{() => n.value}</b></div>);
  expect(b.textContent).toBe("first0");
  again();
  expect(b.textContent).toBe("first0"); // still broken
  broken = false;
  again();
  expect(b.textContent).toBe("n00");
  n.value = 1;
  expect(b.textContent).toBe("n11");
  n.value = 2;
  expect(b.textContent).toBe("later2");
  n.value = 3;
  expect(b.textContent).toBe("later3"); // the part is gone, not half alive
  again();
  expect(b.textContent).toBe("n33");
});

test("<Catch> in <Catch>: the nearest one takes it, a failing fallback goes to the next", () => {
  const n = signal(0), b = box();
  render(b, () => (
    <Catch fallback={() => "outer"}>{() => <p>
      a<Catch fallback={(e) => { if (n.value === 2) throw e; return "inner"; }}>{() => () => { if (n.value) throw new Error("x"); return "ok"; }}</Catch>
    </p>}</Catch>
  ));
  expect(b.textContent).toBe("aok");
  n.value = 2;
  expect(b.textContent).toBe("outer");
});

test("<Catch> with a child that is not a function says what to write", () => {
  expect(() => <Catch fallback={() => "x"}>{(<p />) as never}</Catch>).toThrow("lean: <Catch> needs a function");
});

test("onMount runs once the part is in the document, not when it left before", async () => {
  const b = box(), on = signal(true), seen: boolean[] = [];
  const Part = () => { let el!: HTMLElement; onMount(() => seen.push(el.isConnected)); return <i ref={(x) => (el = x)}>x</i>; };
  render(b, () => <p>{() => (on.value ? <Part /> : null)}</p>);
  await Promise.resolve();
  expect(seen).toEqual([true]);
  on.value = false; on.value = true; on.value = false;
  await Promise.resolve();
  expect(seen).toEqual([true]);
});

test("a write while drawing, and an effect that writes, end right", () => {
  const b = box(), n = signal(1), twice = signal(0);
  const Part = () => { effect(() => { twice.value = n.value * 2; }); return <i>{() => twice.value}</i>; };
  render(b, () => <p>{() => n.value}<Part /></p>);
  n.value = 4;
  expect(b.textContent).toBe("48");
});
