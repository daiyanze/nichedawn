/** Select menus (ui/select.ts) in a pretend browser: the button says what the select holds, the menu sets it, keys move. */
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost/" });
// a mouse: the menus replace selects only where the pointer is fine
window.matchMedia = ((q: string) => ({ matches: q.includes("pointer:fine"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
const { startSelectMenus } = await import("../ui/select");
afterAll(async () => { await GlobalRegistrator.unregister(); });

const root = document.createElement("main");
document.body.append(root);
const settle = () => new Promise((r) => setTimeout(r, 0));
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

let sel: HTMLSelectElement, btn: HTMLButtonElement, menu: HTMLElement;
const changes: string[] = [];
beforeAll(async () => {
  root.innerHTML = '<label for="s">Size</label><select id="s"><option value="25">25</option><option value="50" selected>50</option><option value="100">100</option></select>';
  startSelectMenus(root);
  sel = root.querySelector("select")!;
  sel.addEventListener("change", () => changes.push(sel.value));
  btn = root.querySelector(".selbtn")!;
  menu = root.querySelector(".ddmenu")!;
});

test("the select stays, hidden, and the button shows its choice and its label", () => {
  expect(sel.classList.contains("sel-native")).toBe(true);
  expect(btn.textContent).toBe("50");
  expect(btn.getAttribute("aria-label")).toBe("Size");
  expect(menu.hidden).toBe(true);
});

test("opening shows every option with the chosen one marked; picking one sets the select and fires change", () => {
  btn.click();
  expect(menu.hidden).toBe(false);
  expect(btn.getAttribute("aria-expanded")).toBe("true");
  const items = [...menu.querySelectorAll("button")];
  expect(items.map((b) => b.textContent)).toEqual(["25", "50", "100"]);
  expect(items.map((b) => b.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
  expect(document.activeElement).toBe(items[1]);
  items[2].click();
  expect(sel.value).toBe("100");
  expect(changes).toEqual(["100"]);
  expect(btn.textContent).toBe("100");
  expect(menu.hidden).toBe(true);
});

test("picking the option already chosen fires nothing", () => {
  btn.click();
  menu.querySelectorAll("button")[2].click();
  expect(changes).toEqual(["100"]);
});

test("keys: arrows move and wrap, a letter jumps, Escape closes and gives focus back", () => {
  key(btn, "ArrowDown");
  const items = () => [...menu.querySelectorAll("button")];
  expect(document.activeElement).toBe(items()[2]);
  key(items()[2], "ArrowDown");
  expect(document.activeElement).toBe(items()[0]);
  key(items()[0], "5");
  expect(document.activeElement).toBe(items()[1]);
  key(items()[1], "Escape");
  expect(menu.hidden).toBe(true);
  expect(document.activeElement).toBe(btn);
});

test("a click outside closes the menu", () => {
  btn.click();
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(menu.hidden).toBe(true);
});

test("a value the page sets itself shows on the button after the next click", async () => {
  sel.value = "25";
  root.dispatchEvent(new Event("click", { bubbles: true }));
  await settle();
  expect(btn.textContent).toBe("25");
});

test("selects added later get a menu too", async () => {
  const s2 = document.createElement("select");
  s2.innerHTML = "<option>a</option><option>b</option>";
  root.append(s2);
  await settle();
  expect(s2.dataset.menu).toBe("1");
});
