/**
 * The app while working on it: bun run dev:web, then http://localhost:3000/app. A saved file under web/ or lean/ shows at once,
 * without a reload where it can (lean/hot.ts). Nothing is built: the data comes from public/ after a `bun run build`,
 * and what is not there (and /api) from SITE, for example a `bun run dev` next to it or the live site.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { writeRoutes } from "../lean/fsroutes";
import { withIcons } from "../web/components/icons";

const site = process.env.SITE ?? "http://localhost:8787";
await writeRoutes("web/pages", "web/routes.gen.ts");
// Bun bundles from the page: the script and the style by their place here; the manifest and the icons are plain files
await mkdir("web/.dev", { recursive: true });
await Bun.write("web/.dev/index.html", withIcons(await Bun.file("web/index.html").text())
  .replace('src="/app.js"', 'src="../app.ts"').replace(/<link rel="(manifest|icon|apple-touch-icon|stylesheet|preload)"[^>]*>\n/g, "")
  .replace("</head>", '<style>@import "/app.css";</style>\n</head>'));
const page = (await import(join(process.cwd(), "web/.dev/index.html"))).default;

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  development: { hmr: true },
  routes: { "/app": page, "/app/*": page },
  async fetch(req) {
    const { pathname, search } = new URL(req.url);
    for (const f of [`web${pathname}`, `public${pathname}`]) if (!pathname.includes("..") && (await Bun.file(f).exists())) return new Response(Bun.file(f));
    return fetch(site + pathname + search, { method: req.method, redirect: "manual" }).catch(() => new Response(`Not in public/, and ${site} does not answer`, { status: 502 }));
  },
});
console.log(`${server.url}app  (data: public/, then ${site})`);
