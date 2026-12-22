import { expect, test } from "bun:test";
import { batch, computed, effect, onCleanup, openScope, scope, selector, signal } from "../reactive";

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

test("nothing sees half of a change: a diamond runs its end once, with both sides new", () => {
  const n = signal(1), twice = computed(() => n.value * 2), plus = computed(() => n.value + 1);
  const seen: string[] = [];
  effect(() => seen.push(`${n.value} ${twice.value} ${plus.value}`));
  n.value = 2;
  expect(seen).toEqual(["1 2 2", "2 4 3"]);
});

test("a computed that comes out the same stops the change there", () => {
  const n = signal(1), odd = computed(() => n.value % 2 === 1);
  let runs = 0;
  effect(() => { runs++; void odd.value; });
  n.value = 3;
  n.value = 5;
  expect(runs).toBe(1);
  n.value = 6;
  expect(runs).toBe(2);
});

test("a computed is worked out only when read, once per change, watched or not", () => {
  const n = signal(1);
  let runs = 0;
  const c = computed(() => { runs++; return n.value * 10; });
  expect(runs).toBe(0);
  expect([c.value, c.value, c.peek(), runs]).toEqual([10, 10, 10, 1]);
  n.value = 2;
  n.value = 3;
  expect([c.value, runs]).toEqual([30, 2]);
  const stop = effect(() => { void c.value; });
  n.value = 4;
  expect([c.value, runs]).toEqual([40, 3]);
  stop();
  n.value = 5;
  expect(runs).toBe(3);
  expect([c.value, runs]).toEqual([50, 4]);
});

test("a computed over a computed, watched late and let go, stays right", () => {
  const n = signal(1), a = computed(() => n.value + 1), b = computed(() => a.value * 2);
  expect(b.value).toBe(4);
  n.value = 2;
  const seen: number[] = [];
  const stop = effect(() => { seen.push(b.value); });
  n.value = 3;
  stop();
  n.value = 4;
  expect(b.value).toBe(10);
  const stop2 = effect(() => { seen.push(b.value); });
  n.value = 5;
  stop2();
  expect(seen).toEqual([6, 8, 10, 12]);
});

test("a computed that throws throws where it is read, and recovers", () => {
  const n = signal<number | null>(null), c = computed(() => { if (n.value === null) throw new Error("none"); return n.value; });
  expect(() => c.value).toThrow("none");
  n.value = 7;
  expect(c.value).toBe(7);
});

test("a computed that reads itself says so", () => {
  const a: { value: number } = computed((): number => b.value + 1), b = computed((): number => a.value + 1);
  expect(() => a.value).toThrow("lean: a computed reads itself");
  expect(() => a.value).toThrow("lean: a computed reads itself");
});

test("an effect inside an effect ends when the outer one runs again, and never runs on what the outer one removed", () => {
  const user = signal<{ name: string } | null>({ name: "Ada" }), seen: string[] = [], gone: string[] = [];
  const has = computed(() => user.value !== null);
  effect(() => {
    if (!has.value) return;
    effect(() => { seen.push(user.value!.name); });
    onCleanup(() => gone.push("off"));
  });
  user.value = { name: "Grace" };
  user.value = null; // the inner effect would throw on null
  user.value = { name: "Mary" };
  expect(seen).toEqual(["Ada", "Grace", "Mary"]);
  expect(gone).toEqual(["off"]);
});

test("one failing effect does not keep the others from running, and the error is thrown to who wrote", () => {
  const n = signal(0);
  let after = 0;
  effect(() => { if (n.value === 1) throw new Error("bad"); });
  effect(() => { after = n.value; });
  expect(() => { n.value = 1; }).toThrow("bad");
  expect(after).toBe(1);
  n.value = 2;
  expect(after).toBe(2);
});

test("an effect may write other signals, and one it reads until it settles", () => {
  const n = signal(15), log: number[] = [];
  effect(() => { if (n.value > 10) n.value = n.value - 1; });
  effect(() => { log.push(n.value); });
  n.value = 12;
  expect([n.value, log[log.length - 1]]).toEqual([10, 10]);
});

test("selector: only the row that was picked and the one that is run again", () => {
  const open = signal(1), isOpen = selector(open);
  const runs = [0, 0, 0, 0], state: boolean[] = [];
  const stops = runs.map((_, i) => effect(() => { runs[i]++; state[i] = isOpen(i); }));
  open.value = 2;
  expect(runs).toEqual([1, 2, 2, 1]);
  expect(state).toEqual([false, false, true, false]);
  stops[2]();
  open.value = 3;
  expect(runs).toEqual([1, 2, 2, 2]);
  expect(isOpen(3)).toBe(true);
});

test("random graphs: every effect always ends on the right value, and runs at most once per change", () => {
  let seed = 7;
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  for (let g = 0; g < 60; g++) {
    const src = Array.from({ length: 4 }, () => signal(rnd(5)));
    const plain: (() => number)[] = src.map((s) => () => s.peek());
    const live: (() => number)[] = src.map((s) => () => s.value);
    for (let i = 0; i < 8; i++) {
      const a = rnd(live.length), b = rnd(live.length), pick = rnd(live.length), k = rnd(3);
      const f = (get: (() => number)[]) => () => (k === 0 ? get[a]() + get[b]() : k === 1 ? get[a]() % 2 : get[pick]() > 2 ? get[a]() : get[b]());
      const c = computed(f([...live]));
      live.push(() => c.value);
      plain.push(f([...plain]));
    }
    const got: number[] = [], runs: number[] = [];
    let stops = live.map((f, i) => effect(() => { got[i] = f(); runs[i] = (runs[i] ?? 0) + 1; }));
    for (let step = 0; step < 25; step++) {
      const before = [...runs];
      if (rnd(4) === 0) batch(() => { for (const s of src) if (rnd(2)) s.value = rnd(5); });
      else src[rnd(4)].value = rnd(5);
      expect(got).toEqual(plain.map((f) => f()));
      expect(runs.every((r, i) => r - before[i] <= 1)).toBe(true);
      if (step === 12) { stops.forEach((s) => s()); stops = live.map((f, i) => effect(() => { got[i] = f(); runs[i]++; })); }
    }
    stops.forEach((s) => s());
  }
});

test("an effect that fails on its first run is gone, and what it wrote still reaches the others", () => {
  const n = signal(0), out = signal(0), seen: number[] = [];
  effect(() => { seen.push(out.value); });
  expect(() => effect(() => { out.value = 1; void n.value; throw new Error("first"); })).toThrow("first");
  n.value = 1; // would throw again if it still ran
  expect(seen).toEqual([0, 1]);
});
