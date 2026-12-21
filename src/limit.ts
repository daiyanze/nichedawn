/**
 * Per-visitor request limits, on the answers that cost something: the instant check (it can read store
 * pages) and everything answered from D1. They use the Workers rate limit bindings of wrangler.jsonc,
 * which count per Cloudflare location and are approximate. Without a binding (tests, a local run with an
 * older wrangler) nothing is limited.
 */
export interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
export interface LimitEnv {
  LIMIT_CHECK?: Limiter;
  LIMIT_API?: Limiter;
}

/** Which limit a path falls under, if any. Pages and data files are static and not limited. */
export function limitFor(path: string): keyof LimitEnv | null {
  if (path === "/api/check") return "LIMIT_CHECK";
  if (path.startsWith("/api/") || path === "/mcp" || path === "/follow.xml") return "LIMIT_API";
  return null;
}

/** The visitor, as Cloudflare saw the connection. */
export const visitor = (req: Request) => req.headers.get("CF-Connecting-IP") ?? "unknown";

/** A 429 when this visitor is over the limit of the path, otherwise null. A limiter that fails lets the request through. */
export async function limited(req: Request, path: string, env: LimitEnv): Promise<Response | null> {
  const name = limitFor(path);
  const limiter = name && env[name];
  if (!limiter) return null;
  let ok = true;
  try {
    ok = (await limiter.limit({ key: visitor(req) })).success;
  } catch (e) {
    console.error("rate limit:", e);
  }
  return ok ? null : Response.json({ error: "Too many requests. Try again in a minute." }, { status: 429, headers: { "Retry-After": "60" } });
}
