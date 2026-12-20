import { expect, test } from "bun:test";
import { batch, computed, effect, openScope, scope, signal } from "../reactive";

test("an effect runs again when a signal it read changes, and only then", () => {
  const a = signal(1), b = signal(10);
  const seen: number[] = [];
  effect(() => seen.push(a.value));
  a.value = 2;
  b.value = 11;
  a.value = 2; // same value: nothing
  expect(seen).toEqual([1, 2]);
});

test("dependencies follow the last run (a branch not taken is not watched)", () => {
  const on = signal(true), x = signal("x"), y = signal("y");
  let runs = 0;
  effect(() => { runs++; void (on.value ? x.value : y.value); });
  on.value = false;
  x.value = "x2"; // no longer read
  expect(runs).toBe(2);
  y.value = "y2";
  expect(runs).toBe(3);
});

test("computed and batch", () => {
  const first = signal("Ada"), last = signal("Lovelace");
  const full = computed(() => `${first.value} ${last.value}`);
  const seen: string[] = [];
  effect(() => seen.push(full.value));
  batch(() => { first.value = "Grace"; last.value = "Hopper"; });
  expect(full.value).toBe("Grace Hopper");
  expect(seen).toEqual(["Ada Lovelace", "Grace Hopper"]);
});

test("stop, scope and openScope end their effects", () => {
  const n = signal(0);
  let a = 0, b = 0, c = 0;
  const stopA = effect(() => { a++; void n.value; });
  const stopB = scope(() => { effect(() => { b++; void n.value; }); });
  const [stopC, close] = openScope();
  effect(() => { c++; void n.value; });
  close();
  n.value = 1;
  expect([a, b, c]).toEqual([2, 2, 2]);
  stopA(); stopB(); stopC();
  n.value = 2;
  expect([a, b, c]).toEqual([2, 2, 2]);
});

test("subscribe gets every new value", () => {
  const s = signal(0), got: number[] = [];
  const off = s.subscribe((v) => got.push(v));
  s.value = 5;
  off();
  s.value = 6;
  expect(got).toEqual([0, 5]);
});
