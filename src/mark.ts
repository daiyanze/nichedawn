/**
 * What tells the staging site from the real one at a glance: the top right corner of every page in violet with STG on it, "[STG]" before the
 * title of the tab, and the icon on violet (web/icons-staging, put in by the build). The Worker adds it to a page on its way out, so a
 * new page has it by itself; without STAGE, which only staging.jsonc sets, nothing here does anything.
 */
interface Stage { STAGE?: string }

const on = (env: Stage) => env.STAGE === "staging";
const TAG = "[STG] ", COLOUR = "#7c3aed";

// the corner itself, cut off at an angle, so that it stays clear of the buttons in the pages' own top bars; it takes no room and lets every click
// through. On a phone the app's Menu button is the one thing that reaches into it, and moves over a little.
const CSS = `#stg{position:fixed;z-index:2000;top:0;right:0;width:52px;height:52px;background:${COLOUR};clip-path:polygon(0 0,100% 0,100% 100%);color:#fff;pointer-events:none;user-select:none;-webkit-user-select:none}
#stg b{position:absolute;top:17px;left:34px;translate:-50% -50%;rotate:45deg;font:700 12px/1 ui-sans-serif,system-ui,sans-serif;letter-spacing:.04em}
@media (max-width:860px){.railtop{padding-right:16px}}
@media (display-mode:window-controls-overlay){#stg{top:env(titlebar-area-height,32px)}}
@media print{#stg{display:none}}`;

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
  // the extension's panel is shown in a frame on the landing page, which has the corner already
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
    .on("body", { element(e) { e.prepend('<div id="stg" translate="no"><b>STG</b></div>', { html: true }); } })
    .transform(out);
}

/** The install manifest under a name and an icon of its own, so the two installed apps are not mixed up (scripts/build.ts). */
export function markedManifest(text: string): string {
  const m = JSON.parse(text) as { name: string; short_name: string; theme_color: string; icons: { src: string }[] };
  return JSON.stringify({ ...m, name: `${m.name} STG`, short_name: `${m.short_name} STG`, theme_color: COLOUR, icons: m.icons.map((i) => ({ ...i, src: `${i.src}?stg` })) }, null, 2);
}
