/**
 * The staging copy of the site (staging.jsonc, docs/operations.md "Staging"): the same code with other settings, and the few things it
 * must never do. Cloudflare Access decides who gets in and it is closed without that; it sends mail to nobody but the people who run the site, and takes no real money.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { isAdmin } from "./auth";
import { addresses, type MailBinding } from "./mail";
import type { ProEnv } from "./stripe";

export interface StageEnv extends ProEnv { VIEW_PASSWORD?: string; RESEND_KEY?: string; ACCESS_TEAM?: string; ACCESS_AUD?: string }

/** The Worker's settings as the rest of the code may see them. The real site's come back as they are. */
export function staged<E extends StageEnv>(env: E): E {
  if (env.STAGE !== "staging") return env;
  const mail = env.EMAIL, own = addresses(env.ALERT_EMAIL_TO ?? "").map((a) => a.toLowerCase());
  const EMAIL: MailBinding | undefined = mail && {
    async send(m) {
      if (!m.to.every((a) => isAdmin(env, a) || own.includes(a.toLowerCase()))) throw new Error("The staging site only sends mail to its administrators.");
      return mail.send({ ...m, subject: `[staging] ${m.subject}` });
    },
  };
  // a test key says so (sk_test_, rk_test_); anything else is not used
  const STRIPE_SECRET_KEY = /^[a-z]+_test_/.test(env.STRIPE_SECRET_KEY ?? "") ? env.STRIPE_SECRET_KEY : undefined;
  // the scheduled mail is for real people
  return { ...env, EMAIL, STRIPE_SECRET_KEY, RESEND_KEY: undefined, VIEW_PASSWORD: undefined };
}

/** Open without Access: Stripe signs its messages (stripe.ts), and whether the site is up says nothing about it. */
const OPEN = new Set(["/api/stripe", "/api/health"]);
const no = (status: number, text: string) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
/** Access's public keys, which it changes every few weeks; jose reads them again when it meets a new one. */
let keys: { team: string; get: JWTVerifyGetKey } | null = null;

/**
 * null when the request may go on, or the answer that stops it. Access stands in front of staging.nichedawn.com only, so the
 * Worker checks its signature itself: the workers.dev address, or an Access application deleted by mistake, opens nothing.
 */
export async function stopped(req: Request, env: StageEnv, get?: JWTVerifyGetKey): Promise<Response | null> {
  if (env.STAGE !== "staging" || OPEN.has(new URL(req.url).pathname)) return null;
  const { ACCESS_TEAM: team, ACCESS_AUD: audience } = env;
  if (!team || !audience) return no(503, "Cloudflare Access is not set up for this site yet, so it stays closed.");
  const token = req.headers.get("Cf-Access-Jwt-Assertion"), issuer = `https://${team}.cloudflareaccess.com`;
  if (!token) return no(403, "This is the staging site. Open it at https://staging.nichedawn.com");
  if (!get) {
    if (keys?.team !== team) keys = { team, get: createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`)) };
    get = keys.get;
  }
  try {
    await jwtVerify(token, get, { issuer, audience });
    return null;
  } catch (e) {
    console.error("access:", e);
    return no(403, "Cloudflare Access did not let this through. Load the page again to log in.");
  }
}
