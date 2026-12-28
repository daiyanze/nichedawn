/**
 * Who is asking: login with Google, GitHub or a six-digit code by e-mail (Better Auth), and the personal tokens of the
 * extension, MCP clients and feed readers. Accounts live in their own D1 database, "nichedawn-accounts", apart from the
 * scan's: the scan rewrites its tables every day and must never be able to touch a person's data.
 *
 * LOGIN (wrangler.jsonc) decides how much of this is on:
 *   off   no accounts at all, the site is as open as before
 *   try   people can log in, and nothing asks them to: for trying the login on the real site
 *   on    the data needs a login or a token (gate.ts says which addresses)
 */
import type { HumanEnv } from "./human";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { admin, emailOTP } from "better-auth/plugins";
import { APP, LOGIN } from "./config";
import type { Db } from "./items";
import { leaveUses, takeUses } from "./left";
import type { MailBinding } from "./mail";
import { mailboxOf } from "./mailbox";
import type { LoginMode, Way } from "./me";
import { forgetPro, type ProEnv } from "./pro";
import { endSubs } from "./prosub";
import { forgetSponsor } from "./sponsors";
import { leaveTrial, startTrial } from "./trial";

/** The part of D1 used for accounts. */
export type AccountsDb = Db & Pick<D1Database, "batch">;

export interface AuthEnv extends HumanEnv {
  LOGIN?: string;
  ACCOUNTS?: AccountsDb;
  /** signs the session cookies; deploy.yml makes it once and nobody ever sees it */
  AUTH_SECRET?: string;
  LOGIN_GOOGLE_ID?: string;
  LOGIN_GOOGLE_SECRET?: string;
  LOGIN_GITHUB_ID?: string;
  LOGIN_GITHUB_SECRET?: string;
  /** sends the codes (mail.ts) */
  EMAIL?: MailBinding;
  /** comma-separated addresses that become administrators when they log in */
  ADMIN_EMAILS?: string;
}

export const loginMode = (env: AuthEnv): LoginMode => (env.ACCOUNTS && env.AUTH_SECRET && (env.LOGIN === "on" || env.LOGIN === "try") ? env.LOGIN : "off");

/** The ways to log in that have their keys. */
export const ways = (env: AuthEnv): Way[] => [
  ...(env.LOGIN_GOOGLE_ID && env.LOGIN_GOOGLE_SECRET ? (["google"] as const) : []),
  ...(env.LOGIN_GITHUB_ID && env.LOGIN_GITHUB_SECRET ? (["github"] as const) : []),
  ...(env.EMAIL ? (["email"] as const) : []),
];

/** Is this address on the list of administrators? The list is typed by hand: commas, semicolons, spaces, new lines and quotes around it all do. */
export const isAdmin = (env: AuthEnv, email: string) => (env.ADMIN_EMAILS ?? "").toLowerCase().split(/[\s,;，；、"'<>]+/).includes(email.toLowerCase());
/** Writes it down, so the list of people shows it too. */
export const makeAdmin = (db: AccountsDb, id: string) => db.prepare("UPDATE user SET role = 'admin' WHERE id = ?").bind(id).all();

function make(env: AuthEnv, origin: string) {
  const db = env.ACCOUNTS!;
  return betterAuth({
    appName: "Nichedawn",
    database: db as unknown as D1Database,
    secret: env.AUTH_SECRET!,
    baseURL: origin,
    basePath: "/api/auth",
    trustedOrigins: [origin],
    onAPIError: { errorURL: `${origin}${APP}/login` },
    telemetry: { enabled: false },
    advanced: { ipAddress: { disableIpTracking: true } },
    logger: { level: "error" },
    // requests are limited by the Worker's own bindings (limit.ts) and by the mails counted in D1 (sendCode)
    rateLimit: { enabled: false },
    socialProviders: {
      ...(env.LOGIN_GOOGLE_ID ? { google: { clientId: env.LOGIN_GOOGLE_ID, clientSecret: env.LOGIN_GOOGLE_SECRET ?? "", prompt: "select_account" as const } } : {}),
      ...(env.LOGIN_GITHUB_ID ? { github: { clientId: env.LOGIN_GITHUB_ID, clientSecret: env.LOGIN_GITHUB_SECRET ?? "" } } : {}),
    },
    session: {
      expiresIn: LOGIN.sessionDays * 86400,
      updateAge: 86400,
      freshAge: LOGIN.freshMinutes * 60,
      // the session is read from its signed cookie for a minute before D1 is asked again: a banned person is out within that minute
      cookieCache: { enabled: true, maxAge: LOGIN.cacheSeconds },
    },
    account: {
      // the code by mail always works, so the last of the others may be taken off
      // a person who is logged in may connect a GitHub or Google account with another address
      accountLinking: { enabled: true, allowUnlinkingAll: true, allowDifferentEmails: true },
      // the keys Google and GitHub give are not used after the login
      encryptOAuthTokens: true,
    },
    user: {
      // the mailbox behind the address (mailbox.ts); the database lets each have one account
      additionalFields: { mailbox: { type: "string", required: false, unique: true, input: false, returned: false } },
      deleteUser: {
        enabled: true,
        // nobody goes on paying for an account that is gone
        beforeDelete: async (u) => {
          await endSubs(env as ProEnv, u.id).catch((e) => { console.error("pro:", e); throw new APIError("BAD_GATEWAY", { code: "SUB_RUNS", message: "the subscription still runs" }); });
          await leaveTrial(env, u).catch((e) => console.error("trial:", e));
        },
        afterDelete: async (u) => { await leaveUses(db, env.AUTH_SECRET!, u); await forget(db, u.id); await forgetPro(db, u.id); await forgetSponsor(db, u); },
      },
    },
    databaseHooks: {
      user: {
        create: {
          // An address nobody proved is not let in: its real owner would later log in by code and share the account with whoever claimed it first.
          before: async (u) => {
            if (!u.emailVerified) return false;
            const mailbox = mailboxOf(u.email);
            // said only now, to somebody who has proved that they read this mailbox. The login page knows the code (web/components/login.tsx).
            if ((await db.prepare("SELECT 1 FROM user WHERE mailbox = ?").bind(mailbox).all()).results.length) throw new APIError("CONFLICT", { code: "MAILBOX_TAKEN", message: "mailbox taken" });
            return { data: { ...u, image: null, role: isAdmin(env, u.email) ? "admin" : "user", mailbox } };
          },
          after: async (u) => { await takeUses(db, env.AUTH_SECRET!, u); await startTrial(env, u); },
        },
      },
      session: {
        create: {
          after: async (s) => {
            const u = (await db.prepare("SELECT email, role FROM user WHERE id = ?").bind(s.userId).all<{ email: string; role: string | null }>()).results[0];
            if (u && u.role !== "admin" && isAdmin(env, u.email)) await makeAdmin(db, s.userId);
          },
        },
      },
    },
    plugins: [
      admin(),
      // the code is made here and sent by sendCode, which can say when the mail did not go out
      emailOTP({ otpLength: 6, expiresIn: LOGIN.codeMinutes * 60, allowedAttempts: LOGIN.codeTries, storeOTP: "hashed", sendVerificationOTP: async () => { throw new Error("Codes are sent by /api/auth/code"); } }),
    ],
  });
}
export type Auth = ReturnType<typeof make>;

/** One per site address and isolate: making it reads every option again. */
const made = new WeakMap<object, Map<string, Auth>>();
export function auth(env: AuthEnv, origin: string): Auth {
  const by = made.get(env.ACCOUNTS!) ?? new Map<string, Auth>();
  made.set(env.ACCOUNTS!, by);
  const a = by.get(origin) ?? make(env, origin);
  by.set(origin, a);
  return a;
}

/** Everything kept about a person besides Better Auth's own rows. */
async function forget(db: AccountsDb, userId: string) {
  await db.prepare("DELETE FROM token WHERE user_id = ?").bind(userId).all();
  await db.prepare("DELETE FROM uses WHERE user_id = ?").bind(userId).all();
  await db.prepare("DELETE FROM feature_uses WHERE user_id = ?").bind(userId).all();
  await db.prepare("DELETE FROM follows WHERE user_id = ?").bind(userId).all();
  await db.prepare("DELETE FROM wins WHERE user_id = ?").bind(userId).all();
  await db.prepare("DELETE FROM mine WHERE user_id = ?").bind(userId).all();
  await db.prepare("DELETE FROM mine_alike WHERE user_id = ?").bind(userId).all();
  await db.prepare("DELETE FROM mail_to WHERE user_id = ?").bind(userId).all();
  await db.prepare("DELETE FROM mail_off WHERE user_id = ?").bind(userId).all();
  await db.prepare("DELETE FROM weekly WHERE user_id = ?").bind(userId).all();
}
