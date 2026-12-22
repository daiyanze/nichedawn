/** context, <Portal>, <Wait> and renderToStream. Run in happy-dom by bun test, and in Chrome by lean/test/chrome.ts. */
import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register({ url: "http://localhost/" });
const { Catch, context, For, hydrate, onMount, Portal, render, signal, Wait } = await import("../../index");
const { renderToStream, renderToString } = await import("../../server");
afterAll(async () => { await GlobalRegistrator.unregister(); });

const box = (html = "") => { const el = document.createElement("div"); el.innerHTML = html; document.body.append(el); return el; };
const tick = () => new Promise((ok) => setTimeout(ok, 5));

const Theme = context("none");
const Name = () => <b>{Theme.use()}</b>;

test("a context reaches everything below it, the nearest one wins, and it ends where it was given", () => {
  const on = signal(false), rows = signal([1]);
  const Page = () => (
    <p>
      <Theme value="a">{() => <><Name /><Theme value="b">{() => <Name />}</Theme><Name />{() => on.value && <Name />}<For each={rows}>{() => <Name />}</For></>}</Theme>
      <Name />
    </p>
  );
  const el = box();
  render(el, Page);
  expect(el.textContent).toBe("abaanone");
  // made later, by a change: still below it
  on.value = true;
  rows.value = [1, 2];
  expect(el.textContent).toBe("abaaaanone");
  on.value = false;
  rows.value = [1];
  const html = renderToString(Page);
  expect(html.replace(/<[^>]+>/g, "")).toBe("abaanone");
  const taken = box(html), b = taken.querySelector("b");
  hydrate(taken, Page);
  on.value = true;
  expect(taken.textContent).toBe("abaaanone");
  expect(taken.querySelector("b")).toBe(b);
});

test("a portal is drawn elsewhere, keeps its context, and leaves with its part", async () => {
  const open = signal(true), n = signal(1), to = box();
  let focused = false;
  const Page = () => (
    <Theme value="dark">{() => <div>{() => open.value && <Portal to={to}>{() => {
      onMount(() => { focused = !!to.querySelector("i"); });
      return <>{() => (n.value > 1 ? <u>{n}</u> : null)}<i>{Theme.use()}</i></>;
    }}</Portal>}</div>}</Theme>
  );
  const el = box(), stop = render(el, Page);
  expect([el.textContent, to.textContent]).toEqual(["", "dark"]);
  await tick();
  expect(focused).toBe(true);
  n.value = 2;
  expect(to.textContent).toBe("2dark");
  open.value = false;
  expect(to.childNodes.length).toBe(0);
  open.value = true;
  stop();
  expect(to.childNodes.length).toBe(0);
  // not on the server; drawn when the page is taken over
  const html = renderToString(Page);
  expect(html.includes("<i>")).toBe(false);
  const stop2 = hydrate(box(html), Page);
  expect(to.textContent).toBe("2dark");
  stop2();
});

test("Wait shows the fallback, then the value; a value at hand is drawn at once; a failure goes to Catch", async () => {
  const el = box();
  render(el, () => <><Wait for={Promise.resolve(3)} fallback={<i>...</i>}>{(n) => <b>{n}</b>}</Wait><Wait for={4}>{(n) => <b>{n}</b>}</Wait>
    <Catch fallback={(e) => (e as Error).message}>{() => <Wait for={Promise.reject<number>(new Error("no"))} fallback="?">{(n) => n}</Wait>}</Catch></>);
  expect(el.textContent).toBe("...4?");
  await tick();
  expect(el.textContent).toBe("34no");
});

test("a stream sends what is ready, waits in order, and is taken over like any server HTML", async () => {
  let go!: (v: string[]) => void;
  const list = new Promise<string[]>((ok) => { go = ok; });
  const Page = ({ list, last }: { list: string[] | Promise<string[]>; last: string | Promise<string> }) => (
    <Theme value="t">{() => <><h1>Head</h1><Wait for={list} fallback="...">{(xs) => <ul>{xs.map((x) => <li>{x}<Name /><Wait for={x === "b" ? last : "."}>{(v) => v}</Wait></li>)}</ul>}</Wait><p>End</p></>}</Theme>
  );
  const r = renderToStream(() => <Page list={list} last={Promise.resolve("!")} />, { before: "<main>", after: () => "</main>" }).getReader(), text = new TextDecoder();
  let got = "";
  for (let i = 0; i < 2; i++) got += text.decode((await r.read()).value);
  expect(got).toContain("<h1>Head</h1>");
  expect(got.includes("End")).toBe(false);
  go(["a", "b"]);
  for (;;) { const { done, value } = await r.read(); if (done) break; got += text.decode(value); }
  expect(got.replace(/<!--.*?-->/g, "")).toBe("<main><h1>Head</h1><ul><li>a<b>t</b>.</li><li>b<b>t</b>!</li></ul><p>End</p></main>");
  expect(renderToString(() => <Page list={list} last="" />)).toContain("...");
  const el = box(got.replace(/<\/?main>/g, "")), h1 = el.querySelector("h1"), li = el.querySelector("li");
  const said: unknown[] = [], was = console.error;
  console.error = (m) => said.push(m);
  hydrate(el, () => <Page list={["a", "b"]} last="!" />);
  console.error = was;
  expect(said).toEqual([]);
  expect([el.querySelector("h1"), el.querySelector("li")]).toEqual([h1, li]);
});

test("a promise that fails in a stream leaves the fallback", async () => {
  const was = console.error;
  console.error = () => {};
  const html = await new Response(renderToStream(() => <p><Wait for={Promise.reject<number>(new Error("no"))} fallback="none">{(n) => n}</Wait></p>)).text();
  console.error = was;
  expect(html.replace(/<!--.*?-->/g, "")).toBe("<p>none</p>");
});
