/**
 * What tells the staging site from the real one at a glance: a small violet STG tag in the top right corner of every page, "[STG]" before the
 * title of the tab, and the icon on violet (web/icons-staging, put in by the build). The Worker adds it to a page on its way out, so a
 * new page has it by itself; without STAGE, which only staging.jsonc sets, nothing here does anything.
 */
interface Stage { STAGE?: string }

const on = (env: Stage) => env.STAGE === "staging";
const TAG = "[STG] ", COLOUR = "#7c3aed";

// small and right in the corner, above the buttons of the pages' own top bars; it takes no room and lets every click through
const CSS = `#stg{position:fixed;z-index:2000;top:0;right:0;padding:0 7px;border-radius:0 0 0 6px;background:${COLOUR};color:#fff;font:600 10px/15px ui-sans-serif,system-ui,sans-serif;letter-spacing:.06em;pointer-events:none;user-select:none;-webkit-user-select:none}
@media (max-width:860px){#stg{padding:0 5px;font-size:9px;line-height:12px}}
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
  // the side panel is shown in a frame on the landing page, which has the tag already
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
