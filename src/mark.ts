/**
 * What tells the staging site from the real one at a glance: a violet bar with STG along the top of every page, "[STG]" before the
 * title of the tab, and the icon on violet (web/icons-staging, put in by the build). The Worker adds it to a page on its way out, so a
 * new page has it by itself; without STAGE, which only staging.jsonc sets, nothing here does anything.
 */
interface Stage { STAGE?: string }

const on = (env: Stage) => env.STAGE === "staging";
const TAG = "[STG] ", COLOUR = "#7c3aed";

// the app is a window of exactly the screen's height, so what the bar takes comes off that. What stays at the top while a page scrolls stays below it.
const CSS = `:root{--stg:20px;scroll-padding-top:var(--stg)}
#stg{position:fixed;z-index:2000;inset:0 0 auto;display:grid;place-items:center;height:var(--stg);background:${COLOUR};color:#fff;font:700 12px/1 ui-sans-serif,system-ui,sans-serif;letter-spacing:.24em;text-indent:.24em;pointer-events:none;user-select:none;-webkit-user-select:none}
body{box-sizing:border-box;padding-top:var(--stg)}
.shell{height:calc(100vh - var(--stg));height:calc(100dvh - var(--stg))}
.adside{top:calc(8px + var(--stg))}
.lptop{top:var(--stg)}.wide .docnav,.wide .doctoc{top:calc(76px + var(--stg))}
@media (max-width:860px){.shell{height:auto}}
@media (display-mode:window-controls-overlay){:root{--stg:env(titlebar-area-height,32px)}#stg{pointer-events:auto;-webkit-app-region:drag;app-region:drag}.shell{padding-top:0}}
@media print{#stg{display:none}body{padding-top:0}}`;

// the pages set their own titles and translate them (web/lib/site.ts, web/shell/i18n.ts): they read and write them without the tag
const JS = `(function(){var t=Object.getOwnPropertyDescriptor(Document.prototype,"title"),p=${JSON.stringify(TAG)};Object.defineProperty(document,"title",{configurable:true,get:function(){var s=t.get.call(document);return s.indexOf(p)===0?s.slice(p.length):s},set:function(s){t.set.call(document,p+s)}})})()`;

/** A request for a page as staging takes it: a browser's copy from before a change to the mark is never "still good". */
export function unmarked(req: Request, env: Stage): Request {
  if (!on(env) || !req.headers.has("If-None-Match") || !req.headers.get("Accept")?.includes("text/html")) return req;
  const headers = new Headers(req.headers);
  headers.delete("If-None-Match");
  return new Request(req, { headers });
}

/** The page with the mark on it; any other answer, and every answer of the real site, as it is. */
export function mark(req: Request, env: Stage, res: Response): Response {
  // the side panel is shown in a frame on the landing page, which has the bar already
  if (!on(env) || !res.body || !res.headers.get("Content-Type")?.startsWith("text/html") || new URL(req.url).pathname.startsWith("/panel/")) return res;
  const out = new Response(res.body, res);
  out.headers.delete("ETag");
  // ?stg: browsers keep an icon for long by its address
  const own = { element(e: Element) { e.setAttribute("href", `${e.getAttribute("href")}?stg`); } };
  return new HTMLRewriter()
    .on("head", { element(e) { e.prepend(`<script>${JS}</script>`, { html: true }); e.append(`<style>${CSS}</style>`, { html: true }); } })
    .on("head > title", { element(e) { e.prepend(TAG); } })
    .on('link[rel="icon"]', own).on('link[rel="apple-touch-icon"]', own)
    // Cloudflare Access lets the manifest through only with the login's cookie
    .on('link[rel="manifest"]', { element(e) { e.setAttribute("crossorigin", "use-credentials"); } })
    .on("body", { element(e) { e.prepend('<div id="stg" translate="no">STG</div>', { html: true }); } })
    .transform(out);
}

/** The install manifest under a name and an icon of its own, so the two installed apps are not mixed up (scripts/build.ts). */
export function markedManifest(text: string): string {
  const m = JSON.parse(text) as { name: string; short_name: string; theme_color: string; icons: { src: string }[] };
  return JSON.stringify({ ...m, name: `${m.name} STG`, short_name: `${m.short_name} STG`, theme_color: COLOUR, icons: m.icons.map((i) => ({ ...i, src: `${i.src}?stg` })) }, null, 2);
}
