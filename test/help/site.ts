// A site with accounts for tests, through the Worker's own fetch, on an in-memory database. No network: Google, GitHub and the mail binding
// are answered here.
import { afterEach } from "bun:test";
import worker, { type Env } from "../../src/index";
import { TRAFFIC } from "../../src/config";
import { random } from "../../src/tokens";
import { accountsDb } from "./accounts";

export const SITE = "https://x.test";
// no scan has a day.json here: its address answers with the app shell, as the real site does for a missing file
// the counts of a request are written at once, not some seconds later
TRAFFIC.flushMs = 0;
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

/** A site with accounts, the mails it sent, and a way to ask it things as one browser. */
export function site(over: Partial<Env> = {}) {
  const a = accountsDb(), mails: { from: { email: string }; to: string[]; subject: string; text: string }[] = [];
  let mailDown = false;
  const env = {
    LOGIN: "on", ACCOUNTS: a.db, AUTH_SECRET: "s".repeat(40), EMAIL: { send: async (m: (typeof mails)[number]) => { if (mailDown) throw Object.assign(new Error("try later"), { code: "E_INTERNAL_SERVER_ERROR" }); mails.push(m); } }, ADMIN_EMAILS: "Boss@x.test",
    LOGIN_GOOGLE_ID: "g", LOGIN_GOOGLE_SECRET: "gs", LOGIN_GITHUB_ID: "h", LOGIN_GITHUB_SECRET: "hs",
    ASSETS: { fetch: async (r: Request) => (r.url.endsWith("/feed.json") ? Response.json([]) : r.url.endsWith("/days.json") ? Response.json({ "2026-12-22": { new: 9, gone: 2, checked: 30, go: 1, ids: 400 } }) : /^\/data\/(?!runs\/.*\/day\.json)/.test(new URL(r.url).pathname) ? Response.json({ path: new URL(r.url).pathname }) : new Response("<html>shell</html>", { headers: { "Content-Type": "text/html" } })) } as unknown as Fetcher,
    ...over,
  } as Env;
  const people = new Map<string, { id: string; email: string; verified: boolean }>();
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    const url = i instanceof Request ? i.url : String(i), h = new Headers(init?.headers ?? (i instanceof Request ? i.headers : undefined));
    const who = people.get((h.get("Authorization") ?? "").replace(/^Bearer /i, ""));
    if (url.includes("login/oauth/access_token")) return Response.json({ access_token: new URLSearchParams(String(init?.body ?? (await (i as Request).text()))).get("code"), token_type: "bearer", scope: "user:email" });
    if (url.includes("api.github.com/user/emails")) return Response.json([{ email: who!.email, primary: true, verified: who!.verified }]);
    if (url.includes("api.github.com/user")) return Response.json({ id: who!.id, login: "gh", name: "Dana", email: null, avatar_url: "" });
    throw new Error(`the test did not expect ${url}`);
  }) as typeof fetch;
  const waits: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as unknown as ExecutionContext;
  function browser() {
    const jar = new Map<string, string>();
    const ask = async (path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
      const headers: Record<string, string> = { Origin: SITE, ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}), ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), ...init.headers };
      const r = await worker.fetch(new Request(path.startsWith("http") ? path : SITE + path, { method: init.method ?? (init.body !== undefined ? "POST" : "GET"), headers, body: init.body !== undefined ? JSON.stringify(init.body) : undefined }), env, ctx);
      for (const c of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)!; if (!v || /max-age=0/i.test(c)) jar.delete(k); else jar.set(k, v); }
      return r;
    };
    const json = async <T>(path: string, init?: Parameters<typeof ask>[1]) => (await ask(path, init)).json() as Promise<T>;
    const byCode = async (email: string) => {
      const sent = await ask("/api/auth/code", { body: { email } });
      if (!sent.ok) return sent;
      return ask("/api/auth/sign-in/email-otp", { body: { email, otp: /\d{6}/.exec(mails.at(-1)!.text)![0] } });
    };
    const byGithub = async (p: { id: string; email: string; verified: boolean }, to = "/api/auth/sign-in/social") => {
      const code = random(12);
      people.set(code, p);
      const { url } = await json<{ url: string }>(to, { body: { provider: "github", callbackURL: "/app", errorCallbackURL: "/app/login" } });
      return ask(`/api/auth/callback/github?code=${code}&state=${encodeURIComponent(new URL(url).searchParams.get("state")!)}`);
    };
    return { ask, json, byCode, byGithub, jar };
  }
  return { env, ...a, mails, browser, settle: () => Promise.all(waits), failMail: () => { mailDown = true; } };
}

/** New accounts of this site start without the free trial: what they may is what everybody may. */
export function noTrial<S extends { rows: (sql: string) => unknown }>(s: S): S {
  s.rows("INSERT INTO settings (key, value, at) VALUES ('trial', '{\"on\":false,\"days\":7}', 0)");
  return s;
}
