/** <For>: rows that stay keep their elements. Run in happy-dom by bun test, and in Chrome by lean/test/chrome.ts. */
import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register({ url: "http://localhost/" });
const { batch, computed, effect, For, onCleanup, render, scope, signal } = await import("../../index");
afterAll(async () => { await GlobalRegistrator.unregister(); });

interface Item { id: number; name: string }
const it = (id: number, name = `n${id}`): Item => ({ id, name });
const put = (fn: () => Parameters<typeof render>[1] extends () => infer C ? C : never) => {
  const box = document.createElement("div");
  document.body.append(box);
  return { box, stop: render(box, fn) };
};

test("a changed item redraws its text, not its row; a row moved is the same row", () => {
  const rows = signal([it(1), it(2), it(3)]);
  let made = 0;
  const { box } = put(() => <ul><For each={rows} key={(r) => r.id}>{(r, i) => { made++; return <li>{() => i.value}:{() => r.value.name}</li>; }}</For></ul>);
  const [a, b, c] = box.querySelectorAll("li");
  rows.value = [it(3), it(1, "one"), it(2)];
  expect([...box.querySelectorAll("li")].map((x) => x.textContent)).toEqual(["0:n3", "1:one", "2:n2"]);
  expect([...box.querySelectorAll("li")].every((x, i) => x === [c, a, b][i])).toBe(true);
  expect(made).toBe(3);
});

test("what a row made ends when it leaves, and not before", () => {
  const rows = signal([1, 2, 3]), n = signal(0), gone: number[] = [], runs: number[] = [];
  const { box, stop } = put(() => <p><For each={rows}>{(r) => {
    const id = r.value;
    effect(() => { void n.value; runs.push(id); });
    onCleanup(() => gone.push(id));
    return <i>{id}</i>;
  }}</For></p>);
  rows.value = [3, 1];
  expect(gone).toEqual([2]);
  runs.length = 0;
  n.value = 1;
  expect(runs).toEqual([1, 3]);
  rows.value = [];
  expect(gone).toEqual([2, 3, 1]);
  rows.value = [9];
  stop();
  expect(gone).toEqual([2, 3, 1, 9]);
  expect(box.textContent).toBe("9");
});

test("rows of several nodes, of text, of nothing, and with a live part on top move whole", () => {
  const rows = signal(["a", "b", "c", "d"]), on = signal(true);
  const { box } = put(() => <p>[<For each={rows}>{(r) => {
    const v = r.value;
    return v === "a" ? <><b>a</b>1</> : v === "b" ? "b" : v === "c" ? null : () => (on.value ? <i>d</i> : "off");
  }}</For>]</p>);
  expect(box.textContent).toBe("[a1bd]");
  rows.value = ["d", "c", "b", "a"];
  expect(box.textContent).toBe("[dba1]");
  on.value = false;
  expect(box.textContent).toBe("[offba1]");
  rows.value = ["a", "d"];
  on.value = true;
  expect(box.textContent).toBe("[a1d]");
  rows.value = [];
  expect(box.textContent).toBe("[]");
});

test("lists in lists, and a list that is itself replaced", () => {
  const groups = signal([{ id: 1, xs: [1, 2] }, { id: 2, xs: [3] }]), show = signal(true);
  const { box } = put(() => <div>{() => show.value ? <For each={groups} key={(g) => g.id}>{(g) => <For each={() => g.value.xs}>{(x) => <b>{x.value}</b>}</For>}</For> : "none"}</div>);
  expect(box.textContent).toBe("123");
  const three = box.querySelectorAll("b")[2];
  groups.value = [{ id: 2, xs: [4, 3] }, { id: 1, xs: [2] }];
  expect(box.textContent).toBe("432");
  expect(box.querySelectorAll("b")[1] === three).toBe(true);
  show.value = false;
  expect(box.textContent).toBe("none");
  groups.value = [];
  show.value = true;
  expect(box.textContent).toBe("");
});

test("the same key twice is drawn twice, with a word about it", () => {
  const said: unknown[] = [], was = console.error;
  console.error = (m: unknown) => said.push(m);
  try {
    const rows = signal([1, 2]);
    const { box } = put(() => <p><For each={rows}>{(r) => <i>{() => r.value}</i>}</For></p>);
    rows.value = [2, 1, 2, 2];
    expect(box.textContent).toBe("2122");
    rows.value = [2, 2, 1];
    expect(box.textContent).toBe("221");
    rows.value = [1];
    expect(box.textContent).toBe("1");
  } finally { console.error = was; }
  expect(String(said[0])).toContain("lean: <For> got the key 2 twice");
});

test("a row that cannot be drawn leaves the list as it was", () => {
  const rows = signal([1, 2]);
  const { box } = put(() => <p><For each={rows}>{(r) => { if (r.value === 3) throw new Error("three"); return <i>{r.value}</i>; }}</For></p>);
  expect(() => { rows.value = [2, 3, 1]; }).toThrow("three");
  expect(box.textContent).toBe("12");
  rows.value = [2, 4, 1];
  expect(box.textContent).toBe("241");
});

test("rows made in a batch with other changes see the final state once", () => {
  const rows = signal([1, 2]), factor = signal(1), shown = computed(() => rows.value.map((x) => x * factor.value));
  let runs = 0;
  const { box } = put(() => <p><For each={() => { runs++; return shown.value; }}>{(r) => <i>{() => `${r.value * factor.value},`}</i>}</For></p>);
  batch(() => { rows.value = [3]; factor.value = 2; });
  expect([box.textContent, runs]).toEqual(["12,", 2]);
});

test("a thousand random changes end as the list says, with every kept row the same element", () => {
  let seed = 42;
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  const rows = signal<Item[]>([]);
  let next = 1, stop = () => {};
  const box = document.createElement("div");
  document.body.append(box);
  stop = scope(() => { render(box, () => <><b>top</b><For each={rows} key={(r) => r.id}>{(r, i) => r.value.id % 5 ? <i data-id={r.value.id}>{() => `${i.value}=${r.value.name};`}</i> : <><i data-id={r.value.id}>{() => `${i.value}=${r.value.name}`}</i>;</>}</For><b>end</b></>); });
  for (let n = 0; n < 1000; n++) {
    let l = [...rows.value];
    const was = new Map([...box.querySelectorAll("i")].map((x) => [x.getAttribute("data-id"), x]));
    switch (rnd(8)) {
      case 0: l.splice(rnd(l.length + 1), 0, ...Array.from({ length: rnd(4) }, () => it(next++))); break;
      case 1: l.splice(rnd(l.length + 1), rnd(4)); break;
      case 2: l.reverse(); break;
      case 3: l.sort((a, b) => ((a.id * 7919) % 13) - ((b.id * 7919) % 13)); break;
      case 4: if (l.length > 1) { const a = rnd(l.length), b = rnd(l.length); [l[a], l[b]] = [l[b], l[a]]; } break;
      case 5: l = l.map((x) => (rnd(3) ? x : it(x.id, `v${n}`))); break;
      case 6: l = l.filter(() => rnd(5)).concat(it(next++)); break;
      case 7: if (!rnd(6)) l = rnd(2) ? [] : Array.from({ length: 6 }, () => it(next++)); else l.push(...l.splice(0, rnd(3))); break;
    }
    rows.value = l;
    expect(box.textContent).toBe(`top${l.map((x, i) => `${i}=${x.name};`).join("")}end`);
    for (const x of box.querySelectorAll("i")) { const w = was.get(x.getAttribute("data-id")); if (w && w !== x) throw new Error("a kept row was made again"); }
  }
  stop();
});
