/**
 * The one place that says who may read what. Every request passes here before anything answers it, and an address this
 * file does not know needs a login: a new path is closed until someone opens it here on purpose.
 *
 * Open to everyone: the landing page, the app's shell (it is the same for all and holds no data), the public summaries of
 * the term and extension pages (written into that shell), the form for corrections and removals, the extensions people built (wins.ts), who sponsors the site and the form to become one (closed inside sponsors.ts until it is opened), the link in a mail that stops such mails, the User Manual, the plain page of the track record, the reports (and their old address, /weekly), the blog, the terms and the privacy policy, what Pro costs (pro.ts, not there until it is sold), where Stripe says that something was paid (every message is signed), the links people post for their extensions (/go, links.ts), whether the site is up (/api/health, and /status that leads to the status page), which version of it is up (/api/live), robots.txt, llms.txt, the sitemap, icons, code and styles.
 */
import { APP } from "./config";

/**
 *   open     anyone
 *   login    a person who is logged in, or a personal token
 *   feed     the same, or the read-only key of a feed address
 *   account  a person who is logged in, in the browser: a token cannot change the account it belongs to
 *   admin    an administrator, in the browser
 */
export type Need = "open" | "login" | "feed" | "account" | "admin";

const FILES = /^\/(manifest\.webmanifest|robots\.txt|sitemap\.xml|llms\.txt|inter\.woff2|agent\.md|landing|(app|landing|blog|chunk-[\w-]+)\.(js|css|js\.map))$/;
const FOLDERS = /^\/(docs|icons|icon|go|panel|blog|legal|manual|record|weekly|report)\/[\w./-]*$/;

/** The first pages of the plain folders. */
const PLAIN = new Set(["/zh", "/pricing", "/pricing/zh", "/status", "/blog", "/manual", "/record", "/report", "/weekly"]);

export function needs(path: string): Need {
  // The file store reads "%2f" and "%64ata" as the letters they stand for, and none of our addresses has a "%":
  // such a path is never taken for an open one.
  if (path.includes("%") || path.includes("\\") || path.includes("//")) return "login";
  if (path.startsWith("/api/admin/")) return "admin";
  if (path === "/api/account" || path.startsWith("/api/account/")) return "account";
  if (path === "/api/health" || path === "/api/live" || path === "/api/stripe" || path === "/api/me" || path.startsWith("/api/auth/") || path === "/api/request" || path === "/api/request/confirm" || path === "/api/mail-off" || path === "/api/wins") return "open";
  if (path === "/api/sponsor" || path === "/api/sponsor/form" || path === "/api/sponsor/seen" || path === "/api/sponsor/github" || path === "/api/sponsor/github.svg" || path.startsWith("/api/sponsor/logo/")) return "open";
  if (path.startsWith("/api/sponsor/")) return "account";
  if (path === "/feed.xml" || path === "/follow.xml") return "feed";
  if (path === "/" || PLAIN.has(path) || path === APP || path.startsWith(`${APP}/`) || FILES.test(path) || FOLDERS.test(path)) return "open";
  return "login";
}

/** What a caller without the right to `path` is told. JSON for the data, plain text for a feed reader. */
export function refusal(need: Need, path: string, origin: string, known: boolean): Response {
  if (known) return Response.json({ error: "This account cannot open that." }, { status: 403 });
  const how = `Make a personal token on ${origin}${APP}/account and send it as "Authorization: Bearer <token>".`;
  if (path === "/mcp") return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: `Nichedawn needs a personal token. ${how}` } }, { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="nichedawn"' } });
  if (need === "feed") return new Response(`This feed needs your own address. Copy it from ${origin}${APP}/account`, { status: 401, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  // an address of nothing is a 404 as it always was, and says no more than that
  if (!path.startsWith("/api/") && !path.startsWith("/data/")) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return Response.json({ error: `Log in to read this. ${how}`, login: true }, { status: 401, headers: { "Cache-Control": "no-store" } });
}

// ---------------------------------------------------------------- a private copy: one password for everything

/** The side panel's page, as the landing page's frame asks for it. */
export const PANEL_PAGE = "/panel/sidepanel.html";
/** The files anyone may read even when the site has a password: the install manifest, the app icons and robots.txt. */
export const OPEN_FILE = /^\/(manifest\.webmanifest|robots\.txt|icons\/[a-z0-9-]+\.(png|svg))$/;

/** True when the site has no password, or the request carries it. */
export function authorized(req: Request, env: { VIEW_PASSWORD?: string }) {
  if (!env.VIEW_PASSWORD) return true;
  const h = req.headers.get("Authorization") ?? "";
  let given = "";
  if (h.startsWith("Bearer ")) given = h.slice(7).trim();
  else if (h.startsWith("Basic ")) {
    try {
      given = atob(h.slice(6)).split(":").slice(1).join(":");
    } catch {
      return false;
    }
  } else return false;
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(env.VIEW_PASSWORD);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
