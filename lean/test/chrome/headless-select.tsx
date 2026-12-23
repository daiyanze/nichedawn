/** createSelect under real keys and a real mouse: where the focus is, what scrolls, what a cut-off box does. */
import { expect, test } from "bun:test";
import { createSelect, render, signal } from "../../index";
import { chrome } from "./shim";

const ITEMS = Array.from({ length: 40 }, (_, i) => ({ value: `v${i}`, label: `Item ${i}` }));
const CODES: Record<string, number> = { Enter: 13, Tab: 9, Escape: 27, " ": 32, ArrowDown: 40, End: 35 };
const press = async (key: string) => {
  const more = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: CODES[key] };
  await chrome("Input.dispatchKeyEvent", { type: "keyDown", ...more, ...(key === "Enter" ? { text: "\r" } : key === " " ? { text: " " } : {}) });
  await chrome("Input.dispatchKeyEvent", { type: "keyUp", ...more });
};
const click = async (el: Element) => {
  const r = el.getBoundingClientRect(), at = { x: r.left + r.width / 2, y: r.top + r.height / 2, button: "left", clickCount: 1 };
  await chrome("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
  await chrome("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
};
async function make(style = "") {
  const value = signal("v3"), el = document.createElement("div");
  el.style.cssText = style;
  document.body.append(el);
  render(el, () => {
    const s = createSelect({ id: "s", items: ITEMS, value });
    return <><label {...s.label}>Pick</label><button {...s.trigger}>{() => s.selected.value?.label}</button>
      <div {...s.list} style="max-height:200px;overflow:auto;background:#fff">{ITEMS.map((x) => <div {...s.option(x)}>{x.label}</div>)}</div><input id="next" /></>;
  });
  await new Promise((ok) => setTimeout(ok, 5));
  const btn = el.querySelector("button")!, list = el.querySelector<HTMLElement>("[role=listbox]")!;
  return { value, btn, list, label: el.querySelector("label")!, opt: (i: number) => list.children[i] };
}
const inView = (box: Element, el: Element) => { const a = box.getBoundingClientRect(), b = el.getBoundingClientRect(); return b.top >= a.top - 1 && b.bottom <= a.bottom + 1; };

test("the focus stays on the button; Space and Enter open it once; Tab chooses and goes on", async () => {
  const { btn, list, value } = await make();
  btn.focus();
  for (const k of [" ", "Enter"]) {
    await press(k);
    expect([k, list.hidden, document.activeElement === btn]).toEqual([k, false, true]);
    await press("Escape");
    expect(list.hidden).toBe(true);
  }
  await press("ArrowDown"); await press("ArrowDown"); await press("Tab");
  expect([value.value, list.hidden, document.activeElement?.id]).toEqual(["v4", true, "next"]);
});

test("the list scrolls to the option the keys are on, and that does not close it", async () => {
  const { btn, list, opt } = await make();
  btn.focus();
  await press("ArrowDown"); await press("End");
  await new Promise((ok) => setTimeout(ok, 50));
  expect([list.hidden, inView(list, opt(39)), document.activeElement === btn]).toEqual([false, true, true]);
});

test("a click on the label takes the focus without opening; a click on an option keeps it on the button", async () => {
  const { btn, list, label, opt, value } = await make();
  await click(label);
  expect([document.activeElement === btn, list.hidden]).toEqual([true, true]);
  await click(btn);
  await click(opt(5));
  expect([value.value, list.hidden, document.activeElement === btn]).toEqual(["v5", true, true]);
});

test("at the foot of the window, in a box that cuts things off, it opens upwards and whole", async () => {
  const { btn, list } = await make("position:fixed;bottom:0;left:20px;height:60px;overflow:hidden");
  await click(btn);
  const r = list.getBoundingClientRect();
  expect([list.dataset.side, r.bottom <= btn.getBoundingClientRect().top, r.top >= 0]).toEqual(["top", true, true]);
  // what is seen at its middle is the list itself, not what lies outside the box
  expect(list.contains(document.elementFromPoint(r.left + 10, r.top + 20))).toBe(true);
});
