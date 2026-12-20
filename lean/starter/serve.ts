/**
 * Runs the starter: bundles app.ts, then serves this folder with the single-page fallback a real host needs
 * (every unknown address gets index.html). Run from the repository root: bun lean/starter/serve.ts
 */
const here = import.meta.dir;
const out = await Bun.build({ entrypoints: [`${here}/app.ts`], target: "browser", format: "esm" });
if (!out.success) { for (const l of out.logs) console.error(l); process.exit(1); }
const js = await out.outputs[0].text();
const port = Number(process.env.PORT ?? 3000);
Bun.serve({
  port,
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/app.js") return new Response(js, { headers: { "content-type": "text/javascript" } });
    if (path === "/lean.css") return new Response(Bun.file(`${here}/../lean.css`));
    if (path.startsWith("/data/")) {
      const f = Bun.file(`${here}${path}`);
      return (await f.exists()) ? new Response(f) : new Response("Not found", { status: 404 });
    }
    return new Response(Bun.file(`${here}/index.html`), { headers: { "content-type": "text/html" } });
  },
});
console.log(`http://localhost:${port}`);
