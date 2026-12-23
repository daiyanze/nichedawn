/**
 * The staging copy of the site (staging.jsonc, README "Staging"): the same code with other settings, and the few things it
 * must never do. It is closed without a password, sends mail to nobody but the people who run the site, and takes no real money.
 */
import { isAdmin } from "./auth";
import { addresses, type MailBinding } from "./mail";
import type { ProEnv } from "./stripe";

export interface StageEnv extends ProEnv { STAGE?: string; VIEW_PASSWORD?: string }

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
  return { ...env, EMAIL, STRIPE_SECRET_KEY };
}

/** The answer to everything while the staging site has no password: it must not stand open because a secret is missing. */
export const unlocked = (env: StageEnv): Response | null =>
  env.STAGE === "staging" && !env.VIEW_PASSWORD ? new Response("This copy has no password yet, so it stays closed.", { status: 503, headers: { "Cache-Control": "no-store" } }) : null;
