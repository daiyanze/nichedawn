/** Mistakes in using lean come back as messages that name the mistake and the fix (dev.ts). */
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, expect, spyOn, test } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost/" });
const { effect, signal } = await import("../reactive");
afterAll(async () => { await GlobalRegistrator.unregister(); });

test("a component that awaits, or returns nothing, says so by name", () => {
  async function Rows() { return <p />; }
  function Empty() { return undefined as unknown as Node; }
  // @ts-expect-error: an async component is the mistake under test
  expect(() => <Rows />).toThrow("lean: <Rows> is async");
  expect(() => <Empty />).toThrow("lean: <Empty> returned nothing");
});

test("a child JSX cannot show names what it got", () => {
  const row = { name: "Grammar", users: 3 };
  // @ts-expect-error: a plain object as a child is the mistake under test
  expect(() => <td>{row}</td>).toThrow('lean: {"name":"Grammar","users":3} is not something JSX can show');
  // @ts-expect-error: a Promise as a child
  expect(() => <td>{Promise.resolve(1)}</td>).toThrow("lean: a Promise was given as a child");
});

test("React names and a table without tbody are pointed out, and still draw", () => {
  const err = spyOn(console, "error").mockImplementation(() => {});
  // @ts-expect-error: className is the mistake under test
  const a = <div className="x" /> as HTMLElement;
  // @ts-expect-error: a lower-case listener
  const b = <button onclick={() => {}} />;
  const t = <table><tr><td>1</td></tr></table> as HTMLElement;
  const said = err.mock.calls.map((c) => String(c[0]));
  expect(said.some((m) => m.includes("is React's name. lean uses the HTML name: class"))).toBe(true);
  expect(said.some((m) => m.includes("Write it as onClick"))).toBe(true);
  expect(said.some((m) => m.includes("JSX does not add <tbody>"))).toBe(true);
  expect([a.tagName, (b as Element).tagName]).toEqual(["DIV", "BUTTON"]);
  expect(t.querySelectorAll("td").length).toBe(1);
  // a table written right says nothing
  err.mockClear();
  const right = <table><tbody><tr><td>1</td></tr></tbody></table>;
  expect(err).not.toHaveBeenCalled();
  expect((right as Element).querySelector("tbody tr")).not.toBeNull();
  err.mockRestore();
});

test("an effect that writes a signal it reads stops with the fix, not a stack overflow", () => {
  const n = signal(0);
  expect(() => effect(() => { n.value = n.value + 1; })).toThrow("lean: an effect changed a signal it also reads");
  // the same write read with peek() is fine
  const m = signal(0);
  effect(() => { m.value = m.peek() + 1; });
  expect(m.peek()).toBe(1);
});
