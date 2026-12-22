/**
 * Three parts for components: a value for everything below (context), something drawn elsewhere on the page
 * (<Portal>), and something that is not here yet (<Wait>). An app that uses none of them carries none of them.
 */
import { oops } from "./dev";
import { type Child, clear, Fragment, type Node_, nodes, plan } from "./jsx-runtime";
import { currentOwner, effect, onCleanup, Owner, signal, untrack } from "./reactive";

const inside = (name: string, c: unknown) => {
  if (typeof c !== "function") throw oops(`<${name}> needs a function as its child, <${name} ...>{() => <Page />}</${name}>: without it the child is drawn before <${name}> can do anything for it.`);
};

/**
 * A value for every component below, without passing it through the ones between:
 *
 *   const Theme = context("light");
 *   <Theme value="dark">{() => <Page />}</Theme>
 *   const Card = () => <p class={Theme.use()}>...</p>
 *
 * use() belongs in a component's body, not in a handler or a computed. The value does not change: for one that does,
 * give a signal and read it in a function, class={() => theme.value}. What the whole app shares is simpler as a signal
 * in a module.
 */
export function context<T>(initial: T) {
  const Give = (p: { value: T; children: () => Child }): Node_ => {
    inside("a context", p.children);
    return Fragment({ children: () => { (currentOwner()!.gives ??= new Map()).set(Give, p.value); return p.children(); } });
  };
  Give.use = (): T => {
    for (let o: Owner | null = currentOwner(); o; o = o.up) if (o.gives?.has(Give)) return o.gives.get(Give) as T;
    return initial;
  };
  return Give;
}

/**
 * Drawn as the last thing in `to` (the body, when not given) instead of here: a dialog, a menu that must not be cut off. It leaves with
 * the part it was written in. Contexts reach into it; events go up from where it is drawn. To focus something in it,
 * use onMount. Not written on the server.
 *
 *   {() => open.value && <Portal>{() => <div role="dialog">...</div>}</Portal>}
 */
export function Portal(p: { to?: Element; children: () => Child }): Node_ {
  inside("Portal", p.children);
  effect(() => untrack(() => {
    const start = document.createTextNode(""), end = document.createTextNode("");
    onCleanup(() => { clear(start, end); end.remove(); });
    (p.to ?? document.body).append(start, ...nodes(p.children()), end);
  }));
  return Fragment({});
}

/**
 * Something that is not here yet: fallback until the promise has its value, then the child with it. A value that is
 * no promise is drawn at once, so the same component serves the page that has its data and the one that waits.
 *
 *   <Wait for={load("/data/x.json")} fallback={<p>Loading...</p>}>{(x) => <Chart data={x} />}</Wait>
 *
 * A promise that fails is an error of this part: <Catch> around it shows it. renderToStream (server.ts) sends what comes
 * before it and goes on when the value is there; renderToString writes the fallback.
 */
export function Wait<T>(p: { for: T | Promise<T>; fallback?: Child; children: (v: T) => Child }): Node_ {
  inside("Wait", p.children);
  const v = p.for, late = v instanceof Promise;
  if (late && plan.wait) return Fragment({ children: plan.wait(v, p.children as (v: unknown) => Child, p.fallback) });
  const got = signal<{ v?: T; e?: unknown } | null>(late ? null : { v });
  if (late) v.then((v) => { got.value = { v }; }, (e) => { got.value = { e }; });
  return Fragment({ children: () => {
    const g = got.value;
    if (!g) return p.fallback;
    if ("e" in g) throw g.e;
    return p.children(g.v as T);
  } });
}
