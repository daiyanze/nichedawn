/**
 * Builds the extension into extension/dist: the panel and the service worker bundled by Bun, the
 * manifest with the site's origin written in, the page, the style, Inter and the icons. Load
 * extension/dist as an unpacked extension. NICHEDAWN_SITE=<origin> builds against another site
 * (a local `wrangler dev`) for testing; the extension a user installs always uses src/config.ts SITE.
 */
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { HOSTED as SITE } from "./src/config";

const here = import.meta.dir, dist = join(here, "dist");
const site = (process.env.NICHEDAWN_SITE ?? SITE).replace(/\/+$/, "");
if (!/^https:\/\/[a-z0-9.-]+$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(site)) throw new Error(`Not a site origin: ${site}`);

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
const r = await Bun.build({ entrypoints: [join(here, "src/panel.ts"), join(here, "src/sitepanel.ts"), join(here, "src/background.ts")], outdir: dist, target: "browser", format: "esm", minify: true });
if (!r.success) { for (const l of r.logs) console.error(l); process.exit(1); }
// the origin is a constant in the code; a test build swaps it in the output only
if (site !== SITE) for (const o of r.outputs) await Bun.write(o.path, (await Bun.file(o.path).text()).replaceAll(SITE, site));
await Bun.write(join(dist, "manifest.json"), (await Bun.file(join(here, "manifest.json")).text()).replace("__SITE__", site));
for (const f of ["sidepanel.html", "sitepanel.html", "panel.css", "sitepanel.css", "icons", "_locales"]) await cp(join(here, f), join(dist, f), { recursive: true });
await cp(join(here, "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"), join(dist, "inter.woff2"));
for (const o of r.outputs) console.log(o.path.replace(here + "/", ""), `${(o.size / 1024).toFixed(1)} KB`);
console.log(`site: ${site}`);
