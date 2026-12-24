/** Asking Stripe, and knowing its messages (/api/stripe) from anybody else's. Used for Pro: pro.ts and prosub.ts. */
import type { AuthEnv } from "./auth";
import type { WatchEnv } from "./watch";

/** STRIPE_SECRET_KEY starts the payments, STRIPE_WEBHOOK_SECRET proves that a message is from Stripe. Without the first nothing can be bought. */
export interface ProEnv extends AuthEnv, WatchEnv { STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; /** "staging" on the staging site (staging.ts) */ STAGE?: string }
export class ProError extends Error { constructor(public status: number, message: string) { super(message); } }
export class StripeError extends Error { constructor(public status: number, message: string) { super(message); } }

const VERSION = "2026-12-16.endive";

/** GET without a form, POST with one. once: the same key asked twice does it once. */
export async function stripe<T>(env: ProEnv, path: string, form?: Record<string, string>, { once, method = form ? "POST" : "GET" }: { once?: string; method?: string } = {}): Promise<T> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method, body: form && new URLSearchParams(form), signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Stripe-Version": VERSION, ...(once ? { "Idempotency-Key": once } : {}) },
  });
  const b = (await r.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!r.ok || !b) throw new StripeError(r.status, `Stripe ${path.split("?")[0]}: ${r.status} ${b?.error?.message ?? ""}`);
  return b;
}

/** Was this body signed by Stripe with our secret, in the last few minutes? */
export async function signedByStripe(body: string, header: string, secret: string, now = Date.now()): Promise<boolean> {
  const parts = header.split(",").map((p) => p.trim().split("=", 2)), t = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (!/^\d+$/.test(t) || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const [k, v] of parts) {
    if (k !== "v1" || !/^[0-9a-f]{64}$/.test(v ?? "")) continue;
    const mac = Uint8Array.from(v.match(/../g)!, (x) => parseInt(x, 16));
    if (await crypto.subtle.verify("HMAC", key, mac, new TextEncoder().encode(`${t}.${body}`))) return true;
  }
  return false;
}
