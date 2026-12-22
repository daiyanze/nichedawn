/**
 * The DOM tests again, in a real Chrome: bun lean/test/chrome.ts. happy-dom has no input methods, no real focus,
 * and its own HTML parser, so what lean says about those is checked here: every test in test/dom (which bun test
 * runs too) and those in test/chrome (only here).
 *
 * The files are bundled with bun:test and happy-dom replaced by the few lines of shim.ts, opened in headless
 * Chrome, and driven over its DevTools protocol. CHROME names the browser when it is not google-chrome.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const here = import.meta.dir, tmp = await mkdtemp(join(tmpdir(), "lean-chrome-"));
const files = [...new Bun.Glob("{dom,chrome}/*.tsx").scanSync(here)].sort();
const entry = join(tmp, "all.ts");
await Bun.write(entry, `import { file, start } from ${JSON.stringify(join(here, "chrome/shim.ts"))};\n${files.map((f) => `file(${JSON.stringify(f)}); await import(${JSON.stringify(join(here, f))});`).join("\n")}\nawait start();`);
const out = await Bun.build({
  entrypoints: [entry], target: "browser", format: "esm",
  tsconfig: join(here, "../tsconfig.json"),
  plugins: [{ name: "shim", setup(b) {
    b.onResolve({ filter: /^(bun:test|@happy-dom\/global-registrator)$/ }, () => ({ path: join(here, "chrome/shim.ts") }));
    b.onResolve({ filter: /^lean\/jsx-(dev-)?runtime$/ }, () => ({ path: join(here, "../jsx-runtime.ts") }));
  } }],
});
if (!out.success) { for (const l of out.logs) console.error(l); process.exit(1); }
const code = await out.outputs[0].text();
const server = Bun.serve({ port: 0, fetch: (r) => new URL(r.url).pathname === "/all.js" ? new Response(code, { headers: { "content-type": "text/javascript" } }) : new Response('<!doctype html><meta charset="utf-8"><body></body>', { headers: { "content-type": "text/html" } }) });

const chrome = Bun.spawn([process.env.CHROME ?? "google-chrome", "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", `--user-data-dir=${join(tmp, "profile")}`, "--remote-debugging-port=0", "about:blank"], { stdout: "ignore", stderr: "pipe" });
let failed = 1;
try {
  let log = "", ws = "";
  const dec = new TextDecoder();
  for await (const chunk of chrome.stderr) { log += dec.decode(chunk); const m = /ws:\/\/[^\s]+/.exec(log); if (m) { ws = m[0]; break; } }
  if (!ws) throw new Error(`Chrome did not start: ${log}`);
  const pages = (await (await fetch(`http://${new URL(ws).host}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const sock = new WebSocket(pages.find((p) => p.type === "page")!.webSocketDebuggerUrl);
  await new Promise((ok, no) => { sock.onopen = ok; sock.onerror = no; });
  let id = 0;
  const waits = new Map<number, (r: { result?: unknown; error?: { message: string } }) => void>();
  const send = (method: string, params: object = {}) => new Promise<{ result?: unknown; error?: { message: string } }>((ok) => { waits.set(++id, ok); sock.send(JSON.stringify({ id, method, params })); });
  const done = new Promise<number>((ok, no) => {
    setTimeout(() => no(new Error("no answer from the page in 60 seconds")), 60_000);
    sock.onmessage = async (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id) { waits.get(m.id)?.(m); waits.delete(m.id); return; }
      if (m.method === "Runtime.exceptionThrown") no(new Error(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
      if (m.method !== "Runtime.bindingCalled") return;
      const msg = JSON.parse(m.params.payload) as { say?: string; end?: number; call?: number; method: string; params: object };
      if (msg.say !== undefined) console.log(msg.say);
      if (msg.end !== undefined) ok(msg.end);
      // a test asks for real input: a key, an input method, a click
      if (msg.call) { const r = await send(msg.method, msg.params); await send("Runtime.evaluate", { expression: `answer(${msg.call}, ${JSON.stringify(r.error?.message ?? null)})` }); }
    };
  });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Runtime.addBinding", { name: "tell" });
  await send("Page.navigate", { url: `http://localhost:${server.port}/` });
  await Bun.sleep(200);
  await send("Page.bringToFront");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Runtime.evaluate", { expression: 'import("/all.js"); 0' });
  failed = await done;
} catch (e) {
  console.error(e);
} finally {
  chrome.kill();
  await chrome.exited;
  server.stop(true);
  await rm(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
