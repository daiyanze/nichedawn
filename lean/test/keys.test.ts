/** Keyboard shortcuts (ui/keys.ts): mod keys, single keys, g then a letter, and keys left alone while typing. */
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost/" });
const { startKeys, rowWalker, typing } = await import("../ui/keys");
afterAll(async () => { await GlobalRegistrator.unregister(); });

const ran: string[] = [];
let paused = false, goShown: boolean[] = [];
startKeys({
  mod: { k: () => ran.push("palette"), b: () => false },
  keys: { "/": () => ran.push("search"), j: () => ran.push("down") },
  go: { t: () => ran.push("go today"), e: () => ran.push("go explore") },
  onGo: (on) => goShown.push(on),
  paused: () => paused,
});
const press = (key: string, o: KeyboardEventInit = {}, target: EventTarget = document.body) => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...o });
  target.dispatchEvent(e);
  return e;
};
const reset = () => { ran.length = 0; goShown = []; };

test("Ctrl or Cmd plus a key runs its handler and stops the browser's own; returning false lets it through", () => {
  reset();
  expect(press("k", { ctrlKey: true }).defaultPrevented).toBe(true);
  expect(press("K", { metaKey: true }).defaultPrevented).toBe(true);
  expect(ran).toEqual(["palette", "palette"]);
  expect(press("b", { ctrlKey: true }).defaultPrevented).toBe(false);
  // a key with no handler is the browser's
  expect(press("c", { ctrlKey: true }).defaultPrevented).toBe(false);
});

test("single keys run, and g then a letter goes to a page", () => {
  reset();
  press("/");
  press("j");
  press("g");
  press("e");
  expect(ran).toEqual(["search", "down", "go explore"]);
  expect(goShown).toEqual([true, false]);
  // g then a letter with no page: nothing, and the g is over
  press("g");
  press("z");
  press("t");
  expect(ran).toEqual(["search", "down", "go explore"]);
});

test("keys are left alone while typing in a field, and while paused; mod keys still work while typing", () => {
  reset();
  const input = document.createElement("input");
  document.body.append(input);
  press("j", {}, input);
  press("g", {}, input);
  press("t", {}, input);
  press("k", { ctrlKey: true }, input);
  expect(ran).toEqual(["palette"]);
  expect(typing(input)).toBe(true);
  expect(typing(document.body)).toBe(false);
  paused = true;
  press("j");
  paused = false;
  expect(ran).toEqual(["palette"]);
});

test("rowWalker marks rows down and up within the table and follows the marked row's link", () => {
  const box = document.createElement("div");
  box.innerHTML = '<table><tbody><tr><td><a href="#a">a</a></td></tr><tr><td><a href="#b">b</a></td></tr></tbody></table>';
  document.body.append(box);
  // happy-dom does no layout: every row counts as shown
  for (const r of box.querySelectorAll("tr")) Object.defineProperty(r, "offsetParent", { get: () => box });
  const rows = rowWalker(() => box);
  const marked = () => [...box.querySelectorAll("tr")].findIndex((r) => r.classList.contains("kcur"));
  expect(rows.open()).toBe(false);
  rows.next();
  expect(marked()).toBe(0);
  rows.next();
  rows.next();
  expect(marked()).toBe(1);
  rows.prev();
  expect(marked()).toBe(0);
  let went = "";
  box.querySelector("a")!.addEventListener("click", (e) => { e.preventDefault(); went = "a"; });
  expect(rows.open()).toBe(true);
  expect(went).toBe("a");
});
