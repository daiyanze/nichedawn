declare const __HOME__: string;
/**
 * The site's own address; the build gives the staging copy another (scripts/build.ts). It used to answer under others: a page opened there is sent to the same page here, so links,
 * bookmarks and search engines move over, and a login never ends up on two addresses.
 */
export const HOME = typeof __HOME__ === "string" ? __HOME__ : "https://nichedawn.com";
/** The status page (src/status), a Worker of its own. /status leads there, so links need not change when its address does. */
export const STATUS_PAGE = "https://status.nichedawn.com";
const OLD_HOSTS = new Set(["nichedawn.grant-dai.com", "nichedawn.ginoalex8964.workers.dev", "www.nichedawn.com"]);

/**
 * The redirect for a request to an old address, or null when it is answered where it is: the data and /mcp, since a
 * client may drop its token or its POST body on the way, and the files of a page that is still open there.
 */
export function moved(req: Request): Response | null {
  const url = new URL(req.url);
  if (!OLD_HOSTS.has(url.hostname) || (req.method !== "GET" && req.method !== "HEAD")) return null;
  if (url.pathname === "/mcp" || /^\/(api|data)\//.test(url.pathname)) return null;
  // browsers say what a request is for; crawlers and feed readers do not, and are sent on
  const dest = req.headers.get("Sec-Fetch-Dest");
  if (dest && dest !== "document") return null;
  return new Response(null, { status: 301, headers: { Location: HOME + url.pathname + url.search, "Cache-Control": "public, max-age=3600", Vary: "Sec-Fetch-Dest" } });
}
