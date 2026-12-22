/** What only a real browser can show: focus, carets, an input method at work, a frame that keeps running. */
import { expect, test } from "bun:test";
import { For, hydrate, render, signal } from "../../index";
import { renderToString } from "../../server";
import { chrome } from "./shim";

const box = () => { const b = document.createElement("div"); document.body.append(b); return b; };
const frame = () => new Promise((ok) => setTimeout(ok, 20));
const type = async (s: string) => { for (const c of s) { await chrome("Input.dispatchKeyEvent", { type: "keyDown", text: c, key: c }); await chrome("Input.dispatchKeyEvent", { type: "keyUp", key: c }); } };

interface Item { id: number; name: string }
function list() {
  const rows = signal<Item[]>([1, 2, 3, 4].map((id) => ({ id, name: `n${id}` }))), b = box();
  render(b, () => <ul><For each={rows} key={(r) => r.id}>{(r) => <li><input value={() => r.value.name} onInput={(e) => { const name = e.currentTarget.value, { id } = r.value; rows.value = rows.value.map((x) => (x.id === id ? { id, name } : x)); }} /></li>}</For></ul>);
  return { rows, b, field: (i: number) => b.querySelectorAll("input")[i] };
}

test("typing in a row whose own list changes with every key: focus, caret and text stay", async () => {
  const { rows, field } = list(), f = field(1);
  f.focus();
  f.setSelectionRange(1, 1);
  await type("abc");
  expect([f.value, f.selectionStart, rows.value[1].name, document.activeElement === f, field(1) === f]).toEqual(["nabc2", 4, "nabc2", true, true]);
});

test("the row being typed in keeps focus and caret when it is the one that moves", async () => {
  const { rows, field } = list(), f = field(0);
  f.focus();
  f.setSelectionRange(1, 1);
  const [a, b, c, d] = rows.value;
  rows.value = [b, c, d, a];
  expect([field(3) === f, document.activeElement === f, f.selectionStart]).toEqual([true, true, 1]);
  await type("x");
  expect(rows.value[3].name).toBe("nx1");
});

test("the same without moveBefore, as in a browser that lacks it", async () => {
  const p = Element.prototype as { moveBefore?: unknown }, had = p.moveBefore;
  delete p.moveBefore;
  try {
    const { rows, field } = list(), f = field(0);
    f.focus();
    f.setSelectionRange(1, 2);
    rows.value = [...rows.value.slice(1), rows.value[0]];
    expect([field(3) === f, document.activeElement === f, f.selectionStart, f.selectionEnd]).toEqual([true, true, 1, 2]);
  } finally { if (had) p.moveBefore = had; }
});

test("an input method at work (Chinese, Japanese) is not cut off by its own field's updates or by rows around it", async () => {
  const { rows, field } = list(), f = field(1);
  const seen: string[] = [];
  for (const t of ["compositionstart", "compositionend"]) f.addEventListener(t, () => seen.push(t));
  f.focus();
  f.setSelectionRange(2, 2);
  await chrome("Input.imeSetComposition", { text: "ni", selectionStart: 2, selectionEnd: 2 });
  rows.value = [{ id: 9, name: "new" }, ...rows.value.filter((r) => r.id !== 4)];
  await chrome("Input.imeSetComposition", { text: "nihao", selectionStart: 5, selectionEnd: 5 });
  expect(seen).toEqual(["compositionstart"]);
  await chrome("Input.insertText", { text: "你好" });
  await frame();
  expect([f.value, rows.value[2].name, document.activeElement === f]).toEqual(["n2你好", "n2你好", true]);
  expect(seen).toEqual(["compositionstart", "compositionend"]);
});

test("a frame keeps its page when its row moves (moveBefore)", async () => {
  if (!("moveBefore" in Element.prototype)) return;
  const rows = signal([1, 2, 3]), b = box();
  render(b, () => <div><For each={rows}>{(r) => <p><iframe srcdoc={`<b>${r.value}</b>`} /></p>}</For></div>);
  await frame(); await frame(); await frame();
  const f = b.querySelector("iframe")!;
  (f.contentWindow as unknown as { mark: number }).mark = 7;
  rows.value = [2, 3, 1];
  await frame();
  expect((f.contentWindow as unknown as { mark?: number }).mark).toBe(7);
});

test("hydrate while an input method is at work: the text being composed stays and arrives", async () => {
  const v = signal("a"), b = box(), View = () => <p><input value={v} onInput={(e) => (v.value = e.currentTarget.value)} /><i>{v}</i></p>;
  b.innerHTML = renderToString(View);
  const f = b.querySelector("input")!;
  f.focus();
  f.setSelectionRange(1, 1);
  await chrome("Input.imeSetComposition", { text: "ka", selectionStart: 2, selectionEnd: 2 });
  hydrate(b, View);
  expect([b.querySelector("input") === f, f.value, v.value]).toEqual([true, "aka", "aka"]);
  await chrome("Input.insertText", { text: "か" });
  await frame();
  expect([f.value, v.value, b.querySelector("i")!.textContent]).toEqual(["aか", "aか", "aか"]);
});

test("a radio group, and a scroll position, survive the rows around them", () => {
  const rows = signal(Array.from({ length: 50 }, (_, i) => i)), b = box();
  render(b, () => <div style={{ height: 100, overflow: "auto" }}><For each={rows}>{(r) => <label style={{ display: "block", height: 20 }}><input type="radio" name="g" value={r.value} />{r.value}</label>}</For></div>);
  const s = b.firstElementChild as HTMLElement, pick = b.querySelectorAll("input")[30];
  pick.checked = true;
  s.scrollTop = 400;
  rows.value = [...rows.value.filter((x) => x % 2 === 0 || x > 25), 99];
  expect([pick.checked, pick.isConnected, s.scrollTop > 0]).toEqual([true, true, true]);
});
