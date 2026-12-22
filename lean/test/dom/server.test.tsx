/** renderToString and hydrate: the server's elements stay and come alive. In happy-dom and in Chrome (lean/test/chrome.ts). */
import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register({ url: "http://localhost/" });
const { Catch, effect, For, html, hydrate, onMount, raw, readData, render, signal, toHtml } = await import("../../index");
const { dataTag, renderToString } = await import("../../server");
afterAll(async () => { await GlobalRegistrator.unregister(); });

type View = Parameters<typeof render>[1];
const said: string[] = [];
const was = console.error;
console.error = (m: unknown) => { said.push(String(m)); };
afterAll(() => { console.error = was; });

/** The server's HTML in the page, taken over; and every element that was there before. */
function takeOver(view: View, client: View = view) {
  const box = document.createElement("div");
  document.body.append(box);
  box.innerHTML = renderToString(view);
  const before = [...box.querySelectorAll("*")], shown = box.textContent;
  said.length = 0;
  const stop = hydrate(box, client);
  return { box, stop, kept: () => { const now = [...box.querySelectorAll("*")]; return now.length === before.length && now.every((x, i) => x === before[i]); }, shown };
}
const plain = (h: string) => h.replace(/<!--.*?-->/g, "");

test("html: escaped, attributes as the browser would have them, nothing that only a browser needs", () => {
  const s = signal("<b>");
  expect(renderToString(() => <p class={["a", { b: true }]} style={{ marginTop: 4 }} hidden={false} aria-pressed={false} data-x={'"&'} onClick={() => {}} ref={() => { throw new Error("no"); }}>a &amp; {"<i>"}<br />{3}</p>))
    .toBe('<p class="a b" style="margin-top: 4px" aria-pressed="false" data-x="&quot;&amp;">a &amp; &lt;i&gt;<br>3</p>');
  expect(plain(renderToString(() => <p title={s}>{s}{html`<u>${"<"}</u>`}</p>))).toBe('<p title="&lt;b&gt;">&lt;b&gt;<u>&lt;</u></p>');
  expect(renderToString(() => <div>{raw("<u>x</u>")}</div>)).toBe("<div><u>x</u></div>");
  expect(renderToString(() => <p>{toHtml(<i>x</i>)}</p>)).toBe("<p>&lt;i&gt;x&lt;/i&gt;</p>");
});

test("html: fields, options, text-only tags, svg", () => {
  expect(renderToString(() => <input type="checkbox" checked value="a" disabled={false} />)).toBe('<input type="checkbox" checked="" value="a">');
  expect(renderToString(() => <textarea value={"\n<x>"} />)).toBe("<textarea>\n\n&lt;x&gt;</textarea>");
  expect(renderToString(() => <select value="b"><option value="a">A</option><option value="b">B</option></select>)).toBe('<select><option value="a">A</option><option value="b" selected="">B</option></select>');
  expect(renderToString(() => <script type="application/json">{'{"a":"</script>"}'}</script>)).toBe('<script type="application/json">{"a":"\\u003c/script>"}</script>');
  expect(renderToString(() => <svg viewBox="0 0 1 1"><svg:title>t</svg:title><path d="M0 0" /></svg>)).toBe('<svg viewBox="0 0 1 1"><title>t</title><path d="M0 0"></path></svg>');
  expect(() => renderToString(() => <p {...{ 'x="><script>': 1 }} />)).toThrow("is not an attribute name");
});

test("effects and onMount do not run while HTML is written; a failing part gives its fallback", () => {
  let ran = 0;
  const Part = () => { effect(() => { ran++; }); onMount(() => { ran++; }); return <i>x</i>; };
  expect(renderToString(() => <Part />)).toBe("<i>x</i>");
  expect(ran).toBe(0);
  expect(plain(renderToString(() => <Catch fallback={(e) => <b>{(e as Error).message}</b>}>{() => { throw new Error("no"); }}</Catch>))).toBe("<b>no</b>");
  expect(() => renderToString(() => { throw new Error("whole"); })).toThrow("whole");
  // and the next drawing is a normal one again
  expect((<p>y</p> as HTMLElement).outerHTML).toBe("<p>y</p>");
});

test("data goes over in a tag, whatever it holds", () => {
  const box = document.createElement("div"), data = { t: "</script><b>\u2028 é", n: [1, null] };
  document.body.append(box);
  box.innerHTML = dataTag("d1", data);
  expect(box.children.length).toBe(1);
  expect(readData<typeof data>("d1")).toEqual(data);
});

test("every element stays, and listeners, refs, effects, live parts and lists work", async () => {
  const mk = () => ({ n: signal(1), rows: signal([{ id: 1, t: "a" }, { id: 2, t: "b" }]), log: [] as string[] });
  type S = ReturnType<typeof mk>;
  const App = ({ s }: { s: S }) => {
    let btn!: HTMLElement;
    effect(() => { s.log.push(`effect ${btn.textContent}`); });
    onMount(() => s.log.push(`mount ${btn.isConnected}`));
    return <>
      <h1 class={() => (s.n.value > 1 ? "many" : "one")}>n is {s.n}, {() => (s.n.value > 1 ? <b>many</b> : null)}</h1>
      <button type="button" ref={(b) => (btn = b)} onClick={() => s.n.value++}>add</button>
      <ul><For each={s.rows} key={(r) => r.id}>{(r, i) => <li>{() => i.value}{() => r.value.t}</li>}</For></ul>
      <p><For each={s.rows} key={(r) => r.id}>{(r) => <>{() => r.value.t};<i /></>}</For></p>
      <Catch fallback={() => "bad"}>{() => <u>{() => { if (s.n.value === 9) throw new Error("9"); return s.n.value; }}</u>}</Catch>
      {html`<em>raw</em>`}tail
    </>;
  };
  const s = mk(), other = mk();
  const { box, kept, shown, stop } = takeOver(() => <App s={other} />, () => <App s={s} />);
  expect(said).toEqual([]);
  expect(kept()).toBe(true);
  expect(box.textContent).toBe(shown);
  await Promise.resolve();
  expect(s.log).toEqual(["effect add", "mount true"]);
  const lis = [...box.querySelectorAll("li")];
  box.querySelector("button")!.click();
  expect(box.querySelector("h1")!.outerHTML.replace(/<!--.*?-->/g, "")).toBe('<h1 class="many">n is 2, <b>many</b></h1>');
  s.rows.value = [{ id: 2, t: "B" }, { id: 3, t: "c" }, { id: 1, t: "a" }];
  expect([...box.querySelectorAll("li")].map((x) => x.textContent)).toEqual(["0B", "1c", "2a"]);
  expect(box.querySelectorAll("li")[0] === lis[1] && box.querySelectorAll("li")[2] === lis[0]).toBe(true);
  expect(box.querySelector("p")!.textContent).toBe("B;c;a;");
  s.n.value = 9;
  expect(box.textContent).toContain("badrawtail");
  s.rows.value = [];
  expect([box.querySelectorAll("li").length, box.querySelector("p")!.textContent]).toEqual([0, ""]);
  stop();
});

test("empty and lone live parts, texts side by side, and a text that differs", () => {
  const v = signal<string | number>(""), w = signal("w");
  const { box, kept } = takeOver(() => <p>{v}{w}{"a"}{1}{() => null}{() => [w.value, <i>{v}</i>]}{() => "server"}</p>, () => <p>{v}{w}{"a"}{1}{() => null}{() => [w.value, <i>{v}</i>]}{() => "client"}</p>);
  expect([said.length, kept(), box.textContent]).toEqual([0, true, "wa1wclient"]);
  v.value = 5; w.value = "W";
  expect(box.textContent).toBe("5Wa1W5client");
});

test("what was typed, ticked and picked before the code came stays, and reaches the signals", () => {
  const f = { t: signal("a"), c: signal(false), s: signal("x"), area: signal("one") };
  const Form = () => <form>
    <input value={f.t} onInput={(e) => (f.t.value = e.currentTarget.value)} />
    <input type="checkbox" checked={f.c} onChange={(e) => (f.c.value = e.currentTarget.checked)} />
    <select value={f.s} onChange={(e) => (f.s.value = e.currentTarget.value)}><option value="x">x</option><option value="y">y</option></select>
    <textarea value={f.area} onInput={(e) => (f.area.value = e.currentTarget.value)} />
    <b>{f.t}</b>
  </form>;
  const box = document.createElement("div");
  document.body.append(box);
  box.innerHTML = renderToString(() => <Form />);
  const [text, tick] = box.querySelectorAll("input"), sel = box.querySelector("select")!, area = box.querySelector("textarea")!;
  text.value = "typed"; tick.checked = true; sel.value = "y"; area.value = "two";
  text.focus();
  said.length = 0;
  hydrate(box, () => <Form />);
  expect(said).toEqual([]);
  expect([text.value, tick.checked, sel.value, area.value]).toEqual(["typed", true, "y", "two"]);
  expect([f.t.value, f.c.value, f.s.value, f.area.value, box.querySelector("b")!.textContent]).toEqual(["typed", true, "y", "two", "typed"]);
  expect(document.activeElement === text).toBe(true);
  f.t.value = "z";
  expect(text.value).toBe("z");
});

test("other elements than the server's: said where, and drawn right from scratch", () => {
  let effects = 0;
  const { box } = takeOver(() => <div><p>a</p><i>x</i></div>, () => { effect(() => { effects++; }); return <div><p>a</p><b>x</b></div>; });
  expect(box.innerHTML).toBe("<div><p>a</p><b>x</b></div>");
  expect(effects).toBe(1);
  expect(said.join()).toContain("expected <b>, found <i>");
  for (const [a, b] of [[() => <p>a<i /></p>, () => <p>a</p>], [() => <p>a</p>, () => <p>a<i /></p>], [() => <p>{() => "x"}</p>, () => <p>x</p>], [() => "a", () => null]] as [View, View][]) {
    expect(takeOver(a, b).box.textContent).toBe(document.createElement("div").appendChild(render2(b)).textContent);
  }
});
const render2 = (v: View) => { const d = document.createElement("div"); render(d, v); return d; };

test("random trees: written, taken over and changed, they always equal a fresh drawing", () => {
  let seed = 11;
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  for (let round = 0; round < 150; round++) {
    const sigs = Array.from({ length: 4 }, () => signal(rnd(4)));
    type T = { k: number; s: number; c: T[]; t: string };
    const grow = (d: number): T => ({ k: d ? rnd(8) : rnd(2), s: rnd(4), t: "xyz"[rnd(3)], c: d ? Array.from({ length: rnd(4) }, () => grow(d - 1)) : [] });
    const draw = (t: T): ReturnType<View> => {
      const s = sigs[t.s], kids = () => t.c.map(draw);
      switch (t.k) {
        case 0: return t.t;
        case 1: return () => s.value || "";
        case 2: return <i class={() => `c${s.value}`}>{kids()}</i>;
        case 3: return () => (s.value % 2 ? kids() : <b>{kids()}</b>);
        case 4: return <For each={() => Array.from({ length: s.value }, (_, i) => i)}>{(r) => <u>{r.value}{kids()}</u>}</For>;
        case 5: return <For each={() => Array.from({ length: s.value }, (_, i) => (i * 7 + s.value) % 5)}>{(r) => [r.value, kids()]}</For>;
        case 6: return <Catch fallback={() => <s>f</s>}>{() => <>{kids()}{() => { if (s.value === 3) throw new Error("3"); return "ok"; }}</>}</Catch>;
        default: return raw(`<em>${t.t}</em>${t.t}`);
      }
    };
    const tree = grow(3), view = () => <div>{draw(tree)}</div>;
    const { box, kept, stop, shown } = takeOver(view);
    if (said.length) throw new Error(`round ${round}: ${said[0]}`);
    if (!shown!.includes("f") && !kept()) throw new Error(`round ${round}: an element was made again`);
    for (let step = 0; step < 6; step++) {
      sigs[rnd(4)].value = rnd(4);
      // a part that failed keeps its fallback until it is tried again: compared only while none has
      if (plain(box.innerHTML).includes("<s>f</s>")) break;
      const fresh = render2(view);
      expect(plain(box.innerHTML)).toBe(plain(fresh.innerHTML));
      expect(plain(renderToString(view))).toBe(plain(fresh.innerHTML));
    }
    stop();
  }
});
