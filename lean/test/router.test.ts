/**
 * The router in a pretend browser (happy-dom): a page left before it has drawn never reaches the screen, a page's
 * listeners and effects go with it, and #part links land on the part.
 */
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost/" });
const { startRouter, pageSignal } = await import("../router");
const { createLoader } = await import("../data");
const { effect, signal } = await import("../reactive");
const { listen } = await import("../ui/dom");
const { notFound, pageRoute } = await import("../pages");

/** A file whose answer the test hands over when it chooses. */
const gates = new Map<string, (v: unknown) => void>();
const data = createLoader({
  signal: pageSignal,
  fetch: (url) => new Promise((ok) => gates.set(url, (v) => ok(new Response(JSON.stringify(v))))),
});
const open = (url: string, v: unknown) => gates.get(url)!(v);

const outlet = document.createElement("main");
let shown = 0, errors = 0, clicks = 0, newer = false;
const count = signal(0), seen: string[] = [];
const draw = (s: string) => { shown++; outlet.innerHTML = s; };

let router: ReturnType<typeof startRouter>;
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

beforeAll(async () => {
  document.body.append(outlet);
  router = startRouter({
    outlet,
    routes: [
      ["/", () => draw("home")],
      ["/slow", async () => { const v = await data.load<string>("/slow.json"); draw(`slow ${v}`); }],
      ["/fast", () => draw("fast")],
      ["/fails", async () => { await data.load("/fails.json"); throw new Error("broken"); }],
      ["/live", async () => {
        await data.load("/live.json");
        effect(() => { seen.push(`live ${count.value}`); });
        draw("live");
      }],
      ["/listens", () => { listen(document, "pointerdown", () => clicks++); draw("listens"); }],
      ["/doc", () => draw(`<h2 id="intro">Intro</h2><h2 id="part-two">Two</h2>`)],
      ["/day/:day", ({ params }) => (/^\d+$/.test(params.day) ? draw(`day ${params.day}`) : notFound())],
      ["/file", pageRoute(async () => ({ default: () => draw("file"), reads: ({ query }) => [`/f/${query.get("n")}.json`], loading: () => "wait" }))],
    ],
    notFound: () => draw("not found"),
    whole: () => newer,
    load: (u) => data.load(u, { signal: null }),
    onError: () => { errors++; outlet.textContent = "error"; },
  });
  await settle();
});
afterAll(async () => { await GlobalRegistrator.unregister(); });
beforeEach(() => { gates.clear(); data.clear(); shown = errors = 0; });

test("a slow page left for a fast one never lands on top of it", async () => {
  router.go("/slow");
  await settle();
  router.go("/fast");
  await settle();
  open("/slow.json", "late");
  await settle();
  expect(outlet.textContent).toBe("fast");
  expect(location.pathname).toBe("/fast");
  // the file was still read and kept: the next visit draws at once
  router.go("/slow");
  await settle();
  expect(outlet.textContent).toBe("slow late");
});

test("a page left early shows no error, even when it would have failed", async () => {
  router.go("/fails");
  await settle();
  router.go("/fast");
  await settle();
  open("/fails.json", {});
  await settle();
  expect(errors).toBe(0);
  expect(outlet.textContent).toBe("fast");
});

test("the page on screen keeps its effects when a page after it is abandoned", async () => {
  router.go("/live");
  await settle();
  open("/live.json", {});
  await settle();
  expect(outlet.textContent).toBe("live");
  seen.length = 0;
  router.go("/slow"); // never finishes
  await settle();
  count.value++;
  expect(seen).toEqual(["live 1"]); // still on screen, still live
  router.go("/fast");
  await settle();
  count.value++;
  expect(seen).toEqual(["live 1"]); // left: stopped
});

test("a listener a page put on document goes when the page is left", async () => {
  router.go("/listens");
  await settle();
  document.dispatchEvent(new Event("pointerdown"));
  router.go("/fast");
  await settle();
  router.go("/listens");
  await settle();
  router.go("/fast");
  await settle();
  document.dispatchEvent(new Event("pointerdown"));
  expect(clicks).toBe(1);
});

test("a link is left to the browser once the app says a new version is up", async () => {
  router.go("/fast");
  await settle();
  const a = document.createElement("a");
  a.href = "/day/1";
  document.body.append(a);
  let left = false;
  const stop = (e: Event) => { left = !e.defaultPrevented; e.preventDefault(); };
  addEventListener("click", stop);
  newer = true;
  a.click();
  await settle();
  expect([left, outlet.textContent]).toEqual([true, "fast"]);
  newer = false;
  a.click();
  await settle();
  expect([left, location.pathname]).toEqual([false, "/day/1"]);
  removeEventListener("click", stop);
  a.remove();
});

test("a #part link lands on the part; a hash-only change does not draw the page again", async () => {
  const hit: string[] = [];
  const orig = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) { hit.push(this.id); };
  try {
    const a = document.createElement("a");
    a.href = "/doc#part-two";
    document.body.append(a);
    a.click();
    await settle();
    expect(location.pathname + location.hash).toBe("/doc#part-two");
    expect(hit).toEqual(["part-two"]);
    const draws = shown;
    // what the browser does for <a href="#intro"> on the same page: the address changes, then popstate
    history.pushState(null, "", "/doc#intro");
    dispatchEvent(new PopStateEvent("popstate"));
    await settle();
    expect(shown).toBe(draws);
    expect(hit).toEqual(["part-two", "intro"]);
    a.remove();
  } finally {
    HTMLElement.prototype.scrollIntoView = orig;
  }
});

test("a page that finds its address names nothing draws the notFound page", async () => {
  router.go("/day/12");
  await settle();
  expect(outlet.textContent).toBe("day 12");
  router.go("/day/soon");
  await settle();
  expect(outlet.textContent).toBe("not found");
  expect(errors).toBe(0);
});

test("pointing at a link to a page file reads its code, then the files its reads() names", async () => {
  const a = document.createElement("a");
  a.href = "/file?n=7";
  document.body.append(a);
  a.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
  await settle();
  expect([...gates.keys()]).toContain("/f/7.json");
  a.click();
  await settle();
  expect(outlet.textContent).toBe("file");
  a.remove();
});
