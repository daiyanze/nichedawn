/**
 * Per-visitor request limits, on the answers that cost something: the instant check (it can read store
 * pages) and everything answered from D1. They use the Workers rate limit bindings of wrangler.jsonc,
 * which count per Cloudflare location and are approximate. Without a binding (tests, a local run with an
 * older wrangler) nothing is limited.
 */
import { APP } from "./config";

export interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
/** The pages with a summary written by the Worker. */
export const SUMMARY_PAGE = new RegExp(`^${APP}/(term|item)/?$`);

export interface LimitEnv {
  LIMIT_CHECK?: Limiter;
  LIMIT_API?: Limiter;
  LIMIT_PAGE?: Limiter;
  LIMIT_LOGIN?: Limiter;
  LIMIT_ME?: Limiter;
}

/**
 * Which limit a path falls under, if any. The term and extension pages carry a summary the Worker writes (summary.ts):
 * their limit is wide enough for a search engine and stops one visitor from copying them all. Other pages and data files
 * are static and not limited.
 */
export function limitFor(path: string): keyof LimitEnv | null {
  // the first two can read pages of the store, the third goes through every name in it
  if (path === "/api/check" || path === "/api/listing" || path === "/api/name") return "LIMIT_CHECK";
  if (path.startsWith("/api/auth/") || path.startsWith("/api/request")) return "LIMIT_LOGIN";
  // read once by every page that is opened: a count of its own, so that it takes nothing from what the page asks next
  if (path === "/api/me") return "LIMIT_ME";
  // the status page asks every minute, and one answer is kept for everybody (healthz.ts)
  if (path === "/api/health") return null;
  // every open page keeps one connection, and one that is cut is made again
  if (path === "/api/live") return "LIMIT_PAGE";
  // Stripe sends these from a few addresses, and one that is turned away is a payment we hear of late
  if (path === "/api/stripe") return null;
  // so is who sponsors the site, and each page counts that it was seen
  if (path === "/api/wins") return "LIMIT_PAGE";
  if (path === "/api/sponsor" || path === "/api/sponsor/seen" || path.startsWith("/api/sponsor/github") || path.startsWith("/api/sponsor/logo/")) return "LIMIT_PAGE";
  if (path.startsWith("/api/") || path === "/mcp" || path === "/follow.xml") return "LIMIT_API";
  if (path === "/pricing" || path === "/pricing/zh") return "LIMIT_PAGE";
  if (SUMMARY_PAGE.test(path)) return "LIMIT_PAGE";
  return null;
}

/** The visitor, as Cloudflare saw the connection. */
export const visitor = (req: Request) => req.headers.get("CF-Connecting-IP") ?? "unknown";

/** An address as one visitor: with IPv6 one connection has a whole /64 to choose from. */
export function network(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.toLowerCase().split("::"), a = head ? head.split(":") : [], b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}

/** A 429 when this visitor is over the limit of the path, otherwise null. A limiter that fails lets the request through. */
export async function limited(req: Request, path: string, env: LimitEnv): Promise<Response | null> {
  const name = limitFor(path);
  const limiter = name && env[name];
  if (!limiter) return null;
  let ok = true;
  try {
    ok = (await limiter.limit({ key: network(visitor(req)) })).success;
  } catch (e) {
    console.error("rate limit:", e);
  }
  if (ok) return null;
  if (name === "LIMIT_PAGE" && !path.startsWith("/api/")) return new Response("Too many requests. Try again in a minute.", { status: 429, headers: { "Retry-After": "60" } });
  return Response.json({ error: "Too many requests. Try again in a minute." }, { status: 429, headers: { "Retry-After": "60" } });
}
