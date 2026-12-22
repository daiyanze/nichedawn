/** Presses on an open palette, by mouse and by finger, stay in it: what lies under it is not clicked. */
import { expect, test } from "bun:test";
import { createPalette } from "../../ui/palette";
import { chrome } from "./shim";

const mouse = (type: string, x: number, y: number) => chrome("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
const click = async (x: number, y: number) => { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); };
/** A finger down and up; the browser makes the click from it a moment later. */
const tap = async (x: number, y: number) => {
  await chrome("Emulation.setTouchEmulationEnabled", { enabled: true });
  await chrome("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await chrome("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await new Promise((ok) => setTimeout(ok, 400));
  await chrome("Emulation.setTouchEmulationEnabled", { enabled: false });
};

/** A page that is one big button, and a palette over it with its box at the top left. */
function make() {
  const seen = { page: 0, ran: 0 };
  const under = document.createElement("button");
  under.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
  under.onclick = () => { seen.page++; };
  document.body.append(under);
  const p = createPalette({ items: () => [{ group: "Pages", label: "Today", run: () => { seen.ran++; } }] });
  const root = document.querySelector<HTMLElement>(".pal")!, box = root.querySelector<HTMLElement>(".pal-box")!;
  root.style.cssText = "position:fixed;inset:0;z-index:50";
  box.style.cssText = "width:200px";
  p.open();
  const mid = (sel: string) => { const r = root.querySelector(sel)!.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] as const; };
  return { seen, p, mid };
}

for (const [how, press] of [["a click", click], ["a tap", tap]] as const) {
  test(`${how} beside the box closes the palette and does not reach the page under it`, async () => {
    const { seen, p } = make();
    await press(400, 300);
    expect([p.isOpen(), seen.page]).toEqual([false, 0]);
    await press(400, 300);
    expect(seen.page).toBe(1);
  });

  test(`${how} on an item runs it once and does not reach the page under it`, async () => {
    const { seen, p, mid } = make();
    await press(...mid(".pal-item"));
    expect([p.isOpen(), seen.ran, seen.page]).toEqual([false, 1, 0]);
  });
}

test("a press that starts in the field and ends beside the box (selecting text) leaves the palette open", async () => {
  const { seen, p, mid } = make();
  await mouse("mousePressed", ...mid("input"));
  await mouse("mouseMoved", 400, 300);
  await mouse("mouseReleased", 400, 300);
  expect([p.isOpen(), seen.page]).toEqual([true, 0]);
});
