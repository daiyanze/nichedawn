/** createSelect: what it says about itself and what its keys do. In happy-dom by bun test, in Chrome by lean/test/chrome.ts. */
import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register({ url: "http://localhost/" });
const { createSelect, hydrate, render, signal } = await import("../../index");
const { renderToString } = await import("../../server");
afterAll(async () => { await GlobalRegistrator.unregister(); });

const ITEMS = [
  { value: "a b", label: "Apple" }, { value: "x", label: "Apricot", disabled: true }, { value: "av", label: "Avocado" },
  { value: "b", label: "Banana" }, { value: "c", label: "Cherry" },
];
const Fruit = (p: { value: ReturnType<typeof signal<string>>; disabled?: () => boolean }) => {
  const s = createSelect({ id: "f", items: ITEMS, value: p.value, disabled: p.disabled });
  return (
    <form>
      <label {...s.label}>Fruit</label>
      <button {...s.trigger}>{() => s.selected.value?.label ?? "Choose"}</button>
      <div {...s.list}>{ITEMS.map((x) => <div {...s.option(x)}>{x.label}</div>)}</div>
      <input {...s.field("fruit")} />
    </form>
  );
};
async function make(first = "", disabled?: () => boolean) {
  const value = signal(first), el = document.createElement("div");
  document.body.replaceChildren(el);
  const stop = render(el, () => <Fruit value={value} disabled={disabled} />);
  await new Promise((ok) => setTimeout(ok, 5));
  const btn = el.querySelector("button")!, list = el.querySelector<HTMLElement>("[role=listbox]")!;
  const key = (k: string, more = {}) => { const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more }); btn.dispatchEvent(e); return e; };
  /** The option the keys are on, by both ways it is said. */
  const on = () => {
    const id = btn.getAttribute("aria-activedescendant"), marked = [...el.querySelectorAll("[data-active]")];
    if ((id ?? undefined) !== marked[0]?.id || marked.length > 1) throw new Error("aria-activedescendant and data-active differ");
    return marked[0]?.textContent ?? null;
  };
  return { el, value, btn, list, key, on, stop, opt: (i: number) => el.querySelectorAll<HTMLElement>("[role=option]")[i] };
}

test("closed and open are said in ARIA and in data-state, and the list has its button's name", async () => {
  const { btn, list, value, on } = await make("b");
  expect([btn.getAttribute("role"), btn.getAttribute("aria-expanded"), btn.dataset.state, list.hidden, btn.textContent]).toEqual(["combobox", "false", "closed", true, "Banana"]);
  expect([btn.getAttribute("aria-controls"), btn.getAttribute("aria-labelledby")]).toEqual([list.id, list.getAttribute("aria-labelledby")]);
  btn.click();
  expect([btn.getAttribute("aria-expanded"), btn.dataset.state, list.hidden, on()]).toEqual(["true", "open", false, "Banana"]);
  expect([...list.children].map((x) => x.getAttribute("aria-selected"))).toEqual(["false", "false", "false", "true", "false"]);
  btn.click();
  expect([btn.dataset.state, list.hidden, on(), value.value]).toEqual(["closed", true, null as never, "b"]);
});

test("the arrows move without choosing, pass over what is disabled and stop at the ends", async () => {
  const { key, on, value } = await make();
  key("ArrowDown");
  expect(on()).toBe("Apple");
  key("ArrowUp");
  expect(on()).toBe("Apple");
  key("ArrowDown");
  expect(on()).toBe("Avocado");
  key("End"); key("ArrowDown");
  expect(on()).toBe("Cherry");
  key("Home"); key("PageDown");
  expect([on(), value.value]).toEqual(["Cherry", ""]);
});

test("Enter, Space, Tab and Alt+ArrowUp choose; Escape does not", async () => {
  for (const [k, more, want] of [["Enter", {}, "av"], [" ", {}, "av"], ["Tab", {}, "av"], ["ArrowUp", { altKey: true }, "av"], ["Escape", {}, "a b"]] as const) {
    const { key, value, list, btn } = await make("a b");
    key("Enter"); key("ArrowDown");
    const e = key(k, more);
    expect([k, value.value, list.hidden, e.defaultPrevented]).toEqual([k, want, true, k !== "Tab"]);
    expect(btn.textContent).toBe(want === "av" ? "Avocado" : "Apple");
  }
});

test("letters open the list and go to the option; the same letter goes on to the next", async () => {
  const { key, on } = await make();
  key("a");
  expect(on()).toBe("Apple");
  key("a");
  expect(on()).toBe("Avocado");
  key("a");
  expect(on()).toBe("Apple");
  key("Escape");
  await new Promise((ok) => setTimeout(ok, 720));
  key("c"); key("h");
  expect(on()).toBe("Cherry");
});

test("a shortcut of the page and an input method are left alone", async () => {
  const { key, list } = await make();
  expect([key("a", { ctrlKey: true }).defaultPrevented, key("a", { metaKey: true }).defaultPrevented, key("a", { isComposing: true }).defaultPrevented, list.hidden]).toEqual([false, false, false, true]);
});

test("a click chooses, not on a disabled option; a press outside leaves the choice", async () => {
  const { btn, opt, value, list } = await make("b");
  btn.click(); opt(1).click();
  expect([value.value, list.hidden, opt(1).getAttribute("aria-disabled")]).toEqual(["b", false, "true"]);
  opt(4).click();
  expect([value.value, list.hidden]).toEqual(["c", true]);
  btn.click();
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect([value.value, list.hidden]).toEqual(["c", true]);
});

test("the form sends the value and its reset brings back the first one", async () => {
  const { el, value } = await make("b");
  const form = el.querySelector("form")!;
  value.value = "a b";
  expect(new FormData(form).get("fruit")).toBe("a b");
  form.reset();
  expect([value.value, new FormData(form).get("fruit")]).toEqual(["b", "b"]);
});

test("disabled, and the page left while it is open", async () => {
  const off = signal(true), { btn, list, stop } = await make("", () => off.value);
  btn.click();
  expect([btn.disabled, list.hidden]).toEqual([true, true]);
  off.value = false;
  btn.click();
  expect(list.hidden).toBe(false);
  stop();
  // nothing of it still listens on the document
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(list.hidden).toBe(true);
});

test("written on the server and taken over in the browser", async () => {
  const value = signal("b"), el = document.createElement("div");
  el.innerHTML = renderToString(() => <Fruit value={value} />);
  document.body.replaceChildren(el);
  const btn = el.querySelector("button")!;
  expect([btn.textContent, btn.getAttribute("aria-expanded"), el.querySelector<HTMLElement>("[role=listbox]")!.hidden]).toEqual(["Banana", "false", true]);
  hydrate(el, () => <Fruit value={value} />);
  await new Promise((ok) => setTimeout(ok, 5));
  expect(el.querySelector("button")).toBe(btn);
  btn.click();
  el.querySelectorAll<HTMLElement>("[role=option]")[4].click();
  expect([value.value, btn.textContent]).toEqual(["c", "Cherry"]);
});
