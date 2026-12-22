/** The trace: which write ran what. */
import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register({ url: "http://localhost/" });
const { batch, computed, render, signal } = await import("../../index");
const { trace } = await import("../../debug");
type Update = import("../../debug").Update;
afterAll(async () => { await GlobalRegistrator.unregister(); });

test("a trace names each write, how many parts ran for it, through a computed too, and ends", async () => {
  const a = signal(1), b = signal("x"), twice = computed(() => a.value * 2), el = document.createElement("div");
  const seen: Update[] = [], stop = trace(() => true, (u) => seen.push(u));
  render(el, () => <p title={() => String(twice.value)}>{a}{b}</p>);
  a.value = 2;
  await Promise.resolve();
  expect(seen.map((u) => [u.from, u.to, u.ran])).toEqual([[1, 2, 2]]);
  batch(() => { a.value = 3; a.value = 4; b.value = "y"; });
  await Promise.resolve();
  expect(seen.slice(1).map((u) => [u.from, u.to, u.ran])).toEqual([[2, 4, 2], ["x", "y", 1]]);
  expect(el.textContent).toBe("4y");
  stop();
  a.value = 5;
  await Promise.resolve();
  expect(seen.length).toBe(3);
  expect(el.textContent).toBe("5y");
});
