// The staging copy: shares nothing with the real site, opens only through Cloudflare Access, mails nobody outside, takes no real money. No network.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import worker, { type Env } from "../src/index";
import { sendMail, type MailBinding } from "../src/mail";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { staged, stopped } from "../src/staging";
import { backupDays, missing, settingsSql } from "../scripts/staging";

const config = async (f: string) => (await import(`../${f}`)).default as Record<string, any>;
const ask = (path: string, env: object, init?: RequestInit) => worker.fetch!(new Request(`https://staging.test${path}`, init) as never, env as Env, { waitUntil() {} } as never);

describe("staging.jsonc", () => {
  test("has every binding of wrangler.jsonc, and shares no database, dataset, count or name", async () => {
    const real = await config("wrangler.jsonc"), copy = await config("staging.jsonc");
    const own = ["name", "workers_dev", "d1_databases", "ratelimits", "vars", "triggers", "analytics_engine_datasets"];
    const rest = (c: Record<string, any>) => Object.fromEntries(Object.entries(c).filter(([k]) => !own.includes(k)));
    // a new kind of binding in wrangler.jsonc stops here: give staging one of its own, or list it above
    expect(rest(copy)).toEqual(rest(real));
    for (const [list, key, shared] of [["d1_databases", "binding", "database_name"], ["ratelimits", "name", "namespace_id"], ["analytics_engine_datasets", "binding", "dataset"]]) {
      expect(copy[list].map((x: any) => x[key])).toEqual(real[list].map((x: any) => x[key]));
      for (const x of copy[list]) expect(real[list].map((y: any) => y[shared])).not.toContain(x[shared]);
    }
    expect(copy.name).not.toBe(real.name);
    expect(copy.vars).toMatchObject({ ...real.vars, STAGE: "staging" });
    expect(copy.triggers.crons).toEqual([]);
  });
});

describe("the staging site", () => {
  test("is closed until Access is set up, and to whoever does not come through it", async () => {
    for (const p of ["/", "/robots.txt", "/app", "/api/me"]) {
      expect((await ask(p, { STAGE: "staging", VIEW_PASSWORD: "s" })).status).toBe(503);
      expect((await ask(p, { STAGE: "staging", ACCESS_TEAM: "t", ACCESS_AUD: "a" })).status).toBe(403);
    }
  });
  test("lets in what Access signed for this site and nothing else", async () => {
    const ours = await generateKeyPair("RS256"), other = await generateKeyPair("RS256");
    const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(ours.publicKey)), kid: "1", alg: "RS256" }] });
    const env = { STAGE: "staging", ACCESS_TEAM: "team", ACCESS_AUD: "aud" };
    const through = async (o: { iss?: string; aud?: string; exp?: string; key?: CryptoKey }) => {
      const jwt = await new SignJWT({ email: "me@x.test" }).setProtectedHeader({ alg: "RS256", kid: "1" }).setIssuer(o.iss ?? "https://team.cloudflareaccess.com").setAudience(o.aud ?? "aud").setIssuedAt().setExpirationTime(o.exp ?? "1h").sign(o.key ?? ours.privateKey);
      return (await stopped(new Request("https://staging.test/app", { headers: { "Cf-Access-Jwt-Assertion": jwt } }), env, keys))?.status ?? "in";
    };
    expect(await through({})).toBe("in");
    expect(await through({ aud: "another site" })).toBe(403);
    expect(await through({ iss: "https://other.cloudflareaccess.com" })).toBe(403);
    expect(await through({ exp: "-1h" })).toBe(403);
    expect(await through({ key: other.privateKey })).toBe(403);
    expect((await stopped(new Request("https://staging.test/app", { headers: { "Cf-Access-Jwt-Assertion": "x.y.z" } }), env, keys))?.status).toBe(403);
  });
  test("hears Stripe, which signs what it says, and tells whether it is up", async () => {
    const env = { STAGE: "staging", ACCESS_TEAM: "t", ACCESS_AUD: "a" };
    const r = await ask("/api/stripe", env, { method: "POST", body: "{}" });
    expect([r.status, await r.json()]).toEqual([404, { error: "Not found." }]); // no webhook secret here: the address itself answered
    // not asked for real: the answer is kept a few seconds, and test/status.test.ts may run next
    expect(await stopped(new Request("https://staging.test/api/health"), env)).toBeNull();
    expect((await ask("/api/stripe/x", env, { method: "POST" })).status).toBe(403);
  });
  test("mails only administrators and the alert address, and says where from", async () => {
    const out: string[] = [];
    const EMAIL: MailBinding = { async send(m) { out.push(`${m.to} ${m.subject}`); } };
    const env = staged({ STAGE: "staging", EMAIL, ADMIN_EMAILS: "Me@x.test", ALERT_EMAIL_TO: "alerts@x.test" });
    const m = { subject: "Hi", html: "", text: "" };
    expect(await sendMail(env.EMAIL!, ["me@x.test"], m)).toBeNull();
    expect(await sendMail(env.EMAIL!, ["alerts@x.test"], m)).toBeNull();
    expect(await sendMail(env.EMAIL!, ["someone@y.test"], m)).toContain("only sends mail to its administrators");
    expect(await sendMail(env.EMAIL!, ["me@x.test", "someone@y.test"], m)).toContain("only sends");
    expect(out).toEqual(["me@x.test [staging] Hi", "alerts@x.test [staging] Hi"]);
  });
  test("uses a Stripe key only when it is a test key", () => {
    const key = (k?: string) => staged({ STAGE: "staging", STRIPE_SECRET_KEY: k }).STRIPE_SECRET_KEY;
    expect([key("sk_test_1"), key("rk_test_1"), key("sk_live_1"), key("rk_live_1"), key()]).toEqual(["sk_test_1", "rk_test_1", undefined, undefined, undefined]);
  });
  test("changes nothing on the real site", () => {
    const env = { STRIPE_SECRET_KEY: "rk_live_1", ADMIN_EMAILS: "me@x.test" };
    expect(staged(env)).toBe(env);
  });
});

describe("its keys", () => {
  test("come from the environment staging, never from a secret of the whole repository", async () => {
    type Job = { environment?: { name: string }; needs?: string; steps: { name?: string; id?: string; env?: Record<string, string>; run?: string }[] };
    const read = async (f: string) => (Bun.YAML.parse(await Bun.file(`.github/workflows/${f}.yml`).text()) as { jobs: Record<string, Job> }).jobs;
    const { repository, staging } = await read("staging"), { deploy } = await read("deploy");
    expect([repository!.environment, staging!.environment!.name, deploy!.environment!.name]).toEqual([undefined, "staging", "production"]);
    const give = staging!.steps.find((s) => s.name === "Give the Worker its keys")!, look = repository!.steps.find((s) => s.id === "set")!;
    const { REPOSITORY, ADMIN_EMAILS, ALERT_EMAIL_TO, TURNSTILE_SECRET, ...own } = give.env!; // the two addresses and the check for robots are the same on both sites
    expect(Object.keys(look.env!)).toEqual(Object.keys(own));
    // the step itself, with a wrangler that only says what it is given
    const run = async (names: string) => {
      const env = { ...process.env, ...Object.fromEntries(Object.keys(own).map((k) => [k, "v"])), ADMIN_EMAILS: "a", ALERT_EMAIL_TO: "", TURNSTILE_SECRET: "", CLOUDFLARE_ACCOUNT_ID: "c", REPOSITORY: names };
      const p = Bun.spawn(["bash", "-e", "-c", `bunx() { [ "$3" = list ] && echo '"AUTH_SECRET"' || { cat > /dev/null; echo "put $4"; }; }\n${give.run}`], { env, stdout: "pipe" });
      const out = await new Response(p.stdout).text();
      expect(await p.exited).toBe(0);
      return out.split("\n").filter((l) => l.startsWith("put ")).map((l) => l.slice(4));
    };
    expect(await run("")).toEqual(["ADMIN_EMAILS", "CLOUDFLARE_ACCOUNT_ID", ...Object.keys(own)]);
    expect(await run(" LOGIN_GOOGLE_ID STRIPE_SECRET_KEY")).toEqual(["ADMIN_EMAILS", "CLOUDFLARE_ACCOUNT_ID", "LOGIN_GOOGLE_SECRET", "LOGIN_GITHUB_ID", "LOGIN_GITHUB_SECRET", "STRIPE_WEBHOOK_SECRET", "ANALYTICS_TOKEN"]);
  });
});

describe("its data", () => {
  test("takes the settings of the admin pages over the ones it has", () => {
    const db = new Database(":memory:");
    db.run("CREATE TABLE settings (key TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID");
    db.run("INSERT INTO settings VALUES ('rules', '{\"on\":false}', 1)");
    db.run(settingsSql([{ key: "rules", value: '{"on":true}', at: 2 }, { key: "pro", value: `{"note":"it's"}`, at: 3 }]));
    expect(db.query("SELECT * FROM settings ORDER BY key").all()).toEqual([{ key: "pro", value: `{"note":"it's"}`, at: 3 }, { key: "rules", value: '{"on":true}', at: 2 }]);
  });
  test("adds the days it does not have, oldest first", () => {
    expect(missing(["2026-12-22", "2026-12-20", "notes", "2026-12-21"], "2026-12-20")).toEqual(["2026-12-21", "2026-12-22"]);
    expect(missing(["2026-12-22", "2026-12-21"], null)).toEqual(["2026-12-21", "2026-12-22"]);
  });
  test("looks for backups by their day in Tokyo", () => {
    expect(backupDays(Date.parse("2026-12-26T19:30:00Z"), 2)).toEqual(["2026-12-27", "2026-12-26"]);
  });
});
