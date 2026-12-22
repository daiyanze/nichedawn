/** popover and dropdown (ui/popover.ts): open and close by the button, a press outside, Escape; menu keys. */
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost/" });
const { popover, dropdown } = await import("../ui/popover");
afterAll(async () => { await GlobalRegistrator.unregister(); });

const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const press = (el: Element) => el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));

function make(items = ["Apple", "Banana", "Cherry"]) {
  const box = document.createElement("div"), button = document.createElement("button"), panel = document.createElement("div");
  panel.innerHTML = items.map((t) => `<button type="button">${t}</button>`).join("");
  box.append(button, panel);
  document.body.append(box);
  return { box, button, panel, items: [...panel.querySelectorAll("button")] };
}

test("the button opens and closes it and says so in aria-expanded; a press outside closes it as dismissed", () => {
  const { button, panel } = make();
  const closed: boolean[] = [];
  const p = popover({ button, panel, onClose: (d) => closed.push(d) });
  expect(panel.hidden).toBe(true);
  button.click();
  expect(p.isOpen()).toBe(true);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  press(panel);
  expect(p.isOpen()).toBe(true);
  button.click();
  expect(panel.hidden).toBe(true);
  button.click();
  press(document.body);
  expect(p.isOpen()).toBe(false);
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(closed).toEqual([false, true]);
});

test("Escape closes it, gives the focus back to the button and goes no further", () => {
  const { button, panel, items } = make();
  let outer = 0;
  document.addEventListener("keydown", () => outer++);
  popover({ button, panel });
  button.click();
  items[1].focus();
  key(items[1], "Escape");
  expect(panel.hidden).toBe(true);
  expect(document.activeElement).toBe(button);
  expect(outer).toBe(0);
});

test("it listens to the document only while open", () => {
  const { button, panel } = make();
  const added: string[] = [], was = document.addEventListener.bind(document), wasOff = document.removeEventListener.bind(document);
  document.addEventListener = ((t: string, ...r: unknown[]) => { added.push("+" + t); return (was as (...a: unknown[]) => void)(t, ...r); }) as typeof document.addEventListener;
  document.removeEventListener = ((t: string, ...r: unknown[]) => { added.push("-" + t); return (wasOff as (...a: unknown[]) => void)(t, ...r); }) as typeof document.removeEventListener;
  const p = popover({ button, panel });
  expect(added).toEqual([]);
  p.open();
  p.close();
  document.addEventListener = was;
  document.removeEventListener = wasOff;
  expect(added).toEqual(["+pointerdown", "-pointerdown"]);
});

test("dropdown: opening focuses the current item; arrows wrap, Home and End, letters jump, Tab closes", () => {
  const { button, panel, items } = make();
  const m = dropdown({ button, panel, current: () => items[1] });
  button.click();
  expect(document.activeElement).toBe(items[1]);
  key(items[1], "ArrowDown");
  expect(document.activeElement).toBe(items[2]);
  key(items[2], "ArrowDown");
  expect(document.activeElement).toBe(items[0]);
  key(items[0], "End");
  expect(document.activeElement).toBe(items[2]);
  key(items[2], "a");
  expect(document.activeElement).toBe(items[0]);
  key(items[0], "Tab");
  expect(m.isOpen()).toBe(false);
});

test("dropdown: ArrowDown on the button opens on the first item, ArrowUp on the last", () => {
  const { button, panel, items } = make();
  const m = dropdown({ button, panel, current: () => items[1] });
  key(button, "ArrowDown");
  expect(document.activeElement).toBe(items[0]);
  m.close();
  key(button, "ArrowUp");
  expect(document.activeElement).toBe(items[2]);
});
