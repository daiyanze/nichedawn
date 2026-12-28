/**
 * Is it a person who asks for a login code? Cloudflare Turnstile says: the browser gets a token (web/lib/human.ts), and it is checked here before a mail
 * goes out, so that nobody uses up the day's codes by program. On once the site has both keys; without them codes go out as before.
 */
export interface HumanEnv {
  /** Turnstile's sitekey, which every page may show; its hosts are set in Cloudflare's dashboard */
  TURNSTILE_KEY?: string;
  TURNSTILE_SECRET?: string;
}

/** The sitekey, when the check is on. */
export const humanKey = (env: HumanEnv): string | undefined => (env.TURNSTILE_SECRET ? env.TURNSTILE_KEY || undefined : undefined);

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify", LONGEST = 2048;
/** Answers that say nothing about the visitor: the key is wrong, or Turnstile has trouble. */
const NOT_THEIRS = ["invalid-input-secret", "missing-input-secret", "internal-error"];

/** Does the token hold? It counts once, for five minutes. When Turnstile cannot say, it does: the limits on codes still hold, and nobody is locked out for it. */
export async function isHuman(env: HumanEnv, token: string): Promise<boolean> {
  if (!humanKey(env)) return true;
  if (!token || token.length > LONGEST) return false;
  try {
    const r = await fetch(VERIFY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token }), signal: AbortSignal.timeout(5000) });
    const said = (await r.json()) as { success?: boolean; "error-codes"?: string[] }, why = said["error-codes"] ?? [];
    if (said.success === true) return true;
    if (!why.some((w) => NOT_THEIRS.includes(w))) return false;
    console.error("Turnstile did not check a visitor:", why.join(", "));
  } catch (e) {
    console.error("Turnstile did not answer:", (e as Error).message);
  }
  return true;
}
