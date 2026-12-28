/**
 * The Worker's answers about accounts: who is asking (identify), /api/me (what the pages need to know at the start),
 * /api/auth/* (logging in and out) and /api/account* (the account page). Better Auth's own addresses stay closed except
 * for the few in OPEN: whatever else a later version adds is not reachable until it is listed here.
 */
import { rereadSetOf } from "./rereadset";
import { auth, isAdmin, loginMode, makeAdmin, ways, type AccountsDb, type AuthEnv } from "./auth";
import { LOGIN } from "./config";
import { changeList, cleanList, listOf } from "./follows";
import type { Need } from "./gate";
import { network, visitor } from "./limit";
import { loginCode, sendMail } from "./mail";
import { mailboxOf } from "./mailbox";
import { setMails } from "./mailing";
import { setWeekly, weeklyFor } from "./weeklymail";
import { creditsFor, proApi, keepPro, PAID, ProError, proKept, offerFor, type PaidRow, type ProEnv } from "./pro";
import { FEATURES } from "./features";
import { capsOf, closedTo, forgetRows, hold, isOff, limitOf, pastTrial, rulesOf, setUses, takesPro, usesToday, type Counting } from "./rules";
import { clearSeen } from "./seen";
import type { AccountPage, Me, ProPlan, Tongue } from "./me";
import { ListingError } from "./listing";
import { passAlike } from "./alike";
import { addMine, dropMine } from "./mine";
import { storeReader } from "./storepage";
import { myWins, sendWin, WinError, withdrawWin } from "./wins";
import { humanKey, isHuman } from "./human";
import { isSponsoring } from "./sponsors";
import { keepTrial, trialKept, trialSaid, trialUnread, type TrialRow } from "./trial";
import { dropToken, feedOf, listTokens, makeToken, ownerWith, sha256, TokenError } from "./tokens";

export interface Person { id: string; name: string; email: string; role?: string | null }
export interface Caller {
  person: Person;
  via: "session" | "token";
  /** until when they have Pro, in ms; null without it (pro.ts) */
  pro: number | null;
  /** the lengths of Pro they have paid for that are not over, one that waits behind another too (pro.ts) */
  plans?: ProPlan[];
  /** until when their free trial goes, in ms; null or not there without it (trial.ts) */
  trial?: number | null;
  /** they have no trial, or not any more, and at is when it ended (trial.ts); what follows from it is in rules.ts, pastTrial */
  past?: { at: number | null } | null;
  /** an administrator who turned on real charges: counted, charged and stopped like anybody (rules.ts, unlimited) */
  held?: boolean;
  /** the id of the session, for a login in the browser */
  session?: string;
  /** Set-Cookie lines that keep the login going, to be put on the answer */
  cookies: string[];
}

const OPEN = new Set(["GET /callback/google", "GET /callback/github", "POST /sign-in/social", "POST /link-social", "POST /sign-in/email-otp", "POST /sign-out"]);

const fail = (status: number, error: string, more: object = {}) => Response.json({ error, ...more }, { status, headers: { "Cache-Control": "no-store" } });
const done = (body: object = { ok: true }, cookies: string[] = []) => withCookies(Response.json(body, { headers: { "Cache-Control": "no-store" } }), cookies);

/** Adds the cookies to an answer. One the answer already sets is newer (a changed name, a logout) and stays. */
export function withCookies(res: Response, cookies: string[]): Response {
  const name = (c: string) => c.slice(0, c.indexOf("=")), had = new Set(res.headers.getSetCookie().map(name));
  const add = cookies.filter((c) => !had.has(name(c)));
  if (!add.length) return res;
  const out = new Response(res.body, res);
  for (const c of add) out.headers.append("Set-Cookie", c);
  return out;
}

/** The token or key a request carries. A feed reader and some AI apps can be given an address and nothing else: there the key is part of it. */
export const givenToken = (req: Request, url: URL, need: Need): string | null =>
  /^Bearer\s+(\S+)$/i.exec(req.headers.get("Authorization") ?? "")?.[1] ?? (need === "feed" || url.pathname === "/mcp" ? url.searchParams.get("k") : null);

/** Asked for administrators only. When it cannot be read they go on without limits. */
const heldNow = async (db: AccountsDb, u: { id: string; role?: string | null }) => u.role === "admin" && (await all<{ held: number | null }>(db, "SELECT held FROM user WHERE id = ?", u.id).catch((e) => { console.error("held:", e); return []; }))[0]?.held === 1;

/** What else a request asks about a person, in the one query that says who they are: each query less is room for another reader (docs/operations.md, "Load test"). */
const stand = () => `u.trial_from, u.trial, ${PAID("u.id")}`;
type Stand = TrialRow & PaidRow;
const stood = (db: AccountsDb, id: string, row: Stand | undefined, now: number) => ({ ...keepPro(db, id, row ?? { orders: "[]", subs: "[]" }, now), ...keepTrial(db, id, row, now) });
/** Until when they have Pro or a trial. Trouble with it must not lock anybody out: it is then as it was, or they are treated like anybody on a trial. */
async function until(db: AccountsDb, id: string, now: number, cached: boolean) {
  const pro = cached && proKept(db, id, now), trial = cached && trialKept(db, id, now);
  if (pro && trial) return { ...pro, ...trial };
  try {
    return stood(db, id, (await all<Stand>(db, `SELECT ${stand()} FROM user u WHERE u.id = ?`, id))[0], now);
  } catch (e) {
    console.error("until:", e);
    return { ...(proKept(db, id, now, Infinity) ?? { pro: null, plans: [] }), ...trialUnread(db, id, now) };
  }
}

/** Who sent this request, when it says so in a way `need` takes: a token in the header, a feed key in the address, or the login cookie. */
export async function identify(req: Request, url: URL, env: AuthEnv, need: Need, now = Date.now()): Promise<Caller | null> {
  if (loginMode(env) === "off") return null;
  const db = env.ACCOUNTS!;
  if (need === "login" || need === "feed") {
    const given = givenToken(req, url, need);
    // a token that is no good is not made up for by a cookie: the caller should hear that it stopped working
    if (given) {
      const r = await ownerWith<Stand & { held: number | null }>(db, given, need === "feed", `, u.held, ${stand()}`, now);
      return r && { person: { id: r.id, name: r.name, email: r.email, role: r.role }, via: "token", ...stood(db, r.id, r, now), held: r.role === "admin" && r.held === 1, cookies: [] };
    }
  }
  if (!(req.headers.get("Cookie") ?? "").includes("session_token=")) return null;
  // what an administrator or the account page does asks D1 every time, never the minute-old cookie
  const strict = need === "admin" || need === "account";
  const { response, headers } = await auth(env, url.origin).api.getSession({ headers: req.headers, query: { disableCookieCache: strict }, returnHeaders: true });
  if (!response) return null;
  const u = response.user as Person;
  // put on the list while logged in: it counts at once, not from the next login
  if (u.role !== "admin" && isAdmin(env, u.email)) { await makeAdmin(db, u.id); u.role = "admin"; }
  return { person: { id: u.id, name: u.name, email: u.email, role: u.role ?? null }, via: "session", ...(await until(db, u.id, now, need === "login" || need === "feed")), held: await heldNow(db, u), session: response.session.id, cookies: headers.getSetCookie() };
}

export const allowed = (need: Need, c: Caller | null) => need === "open" || (!!c && (need === "login" || need === "feed" || (c.via === "session" && (need === "account" || c.person.role === "admin"))));

/** The statement that counts one request for data (uses): how much each person reads a day, which the admin pages show. It goes along with the count of the use where there is one. */
export function counting(db: AccountsDb, c: Caller, now = Date.now()): Counting {
  const web = c.via === "session" ? 1 : 0;
  return db.prepare("INSERT INTO uses (user_id, day, web, token, last) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, day) DO UPDATE SET web = web + excluded.web, token = token + excluded.token, last = excluded.last")
    .bind(c.person.id, new Date(now).toISOString().slice(0, 10), web, 1 - web, now);
}

/** Counts a request that a limit stopped, the one per minute (limit.ts) or the one per day (rules.ts). n: how many at once. */
export async function countLimited(env: AuthEnv, c: Caller, now = Date.now(), n = 1) {
  await env.ACCOUNTS!.prepare("INSERT INTO uses (user_id, day, limited) VALUES (?, ?, ?) ON CONFLICT (user_id, day) DO UPDATE SET limited = limited + excluded.limited").bind(c.person.id, new Date(now).toISOString().slice(0, 10), n).all();
}

/** A change must come from a page of this site: the browser says where from, and a page elsewhere cannot lie about it. */
export const sameSite = (req: Request, url: URL) => req.headers.get("Origin") === url.origin;

const body = async (req: Request): Promise<Record<string, unknown>> => {
  try {
    const b: unknown = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Once a day (the cron trigger): what is no longer needed goes. */
export async function sweep(db: AccountsDb, now = Date.now()) {
  const iso = new Date(now).toISOString();
  const usesFrom = new Date(now - LOGIN.keepUsesDays * 86400_000).toISOString().slice(0, 10);
  await db.batch([
    db.prepare("DELETE FROM codes WHERE at < ?").bind(now - 2 * 86400_000),
    db.prepare('DELETE FROM verification WHERE "expiresAt" < ?').bind(iso),
    db.prepare('DELETE FROM session WHERE "expiresAt" < ?').bind(iso),
    db.prepare("DELETE FROM uses WHERE day < ?").bind(usesFrom),
    db.prepare("DELETE FROM feature_uses WHERE day < ?").bind(usesFrom),
    db.prepare("DELETE FROM uses_left WHERE day < ?").bind(iso.slice(0, 10)),
  ] as unknown as D1PreparedStatement[]);
}

// ---------------------------------------------------------------- /api/me and /api/auth/*

export async function me(req: Request, url: URL, env: ProEnv): Promise<Response> {
  if (loginMode(env) === "off") return done({ login: "off", ways: [], user: null } satisfies Me);
  const [c, { rules }] = await Promise.all([identify(req, url, env, "open"), rulesOf(env)]), [offer, on, reread, { days }, left] = await Promise.all([offerFor(env, c, true), isSponsoring(env), rereadSetOf(env), trialSaid(env, rules.on), c && pastTrial(c) ? creditsFor(env, c) : null]);
  const db = env.ACCOUNTS!, [follows, [u]] = c ? await Promise.all([listOf(db, c.person.id), all<{ lang: Tongue | null }>(db, "SELECT lang FROM user WHERE id = ?", c.person.id)]) : [{} as never, []];
  const out: Me = { login: rules.on ? "on" : "try", closed: closedTo(rules, c), off: FEATURES.filter((f) => isOff(rules, f)), reread: reread.set, mcpToken: limitOf(rules, "mcp", null) === 0, ways: ways(env), ...(humanKey(env) && { human: humanKey(env)! }), user: c && { name: c.person.name, email: c.person.email, admin: c.person.role === "admin", ...(c.held && { held: true as const }), follows, lang: u?.lang ?? null, pro: c.pro, trial: c.trial ?? null, ...(rules.on && pastTrial(c) && { past: { at: c.past?.at ?? null, ended: FEATURES.filter((f) => takesPro(rules, f, c) && !(left && left.left >= left.costs[f] && left.costs[f])) } }) }, ...(days && { trialDays: days }), sold: !!offer, selling: !!(offer?.once?.open || offer?.sub?.open), sponsoring: on || c?.person.role === "admin" };
  return done(out, c?.cookies);
}

export async function authApi(req: Request, url: URL, env: AuthEnv): Promise<Response> {
  if (loginMode(env) === "off") return fail(404, "Login is not on.");
  const path = url.pathname.slice("/api/auth".length);
  if (req.method === "POST" && path === "/code") return sameSite(req, url) ? sendCode(req, url, env) : fail(403, "Not from this site.");
  if (!OPEN.has(`${req.method} ${path}`)) return fail(404, "Not found.");
  return auth(env, url.origin).handler(req);
}

const ADDRESS = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

/** POST /api/auth/code { email, lang, human }: makes a code and mails it. How many go out is limited by mailbox, by visitor and in all. */
async function sendCode(req: Request, url: URL, env: AuthEnv, now = Date.now()): Promise<Response> {
  if (!ways(env).includes("email")) return fail(404, "Codes by mail are not set up.");
  const b = await body(req), email = str(b.email).toLowerCase(), lang = b.lang === "zh" ? "zh" : "en";
  if (email.length > 254 || !ADDRESS.test(email)) return fail(400, "That is not an e-mail address.");
  if (!(await isHuman(env, str(b.human)))) return fail(403, "We could not check that you are a person. Try again, or log in another way.");
  const db = env.ACCOUNTS!, address = await sha256(`${env.AUTH_SECRET}:${mailboxOf(email)}`), from = await sha256(`${env.AUTH_SECRET}:${network(visitor(req))}`);
  const most = capsOf((await rulesOf(env, now)).rules).codes, hour = now - 3600_000, day = now - 86400_000;
  // written down before it is mailed, in the one statement that also counts: many asked for at once cannot pass a limit
  const [mine] = await all<{ id: number }>(db, `INSERT INTO codes (at, address, visitor, ok) SELECT ?1, ?2, ?3, 1 FROM (
    SELECT count(*) AS day, coalesce(sum(address = ?2 AND at > ?4), 0) AS address, coalesce(sum(visitor = ?3), 0) AS visitor FROM codes WHERE at > ?5)
    WHERE address < ?6 AND visitor < ?7 AND day < ?8 RETURNING rowid AS id`, now, address, from, hour, day, LOGIN.codesPerHour, LOGIN.codesPerDayPerVisitor, most);
  if (!mine) {
    const [n] = await all<{ n: number }>(db, "SELECT count(*) AS n FROM codes WHERE address = ? AND at > ?", address, hour);
    return fail(429, n.n >= LOGIN.codesPerHour ? "Too many codes to this address. Try again in an hour." : "Too many codes today. Log in another way, or try tomorrow.");
  }
  const code = await auth(env, url.origin).api.createVerificationOTP({ body: { email, type: "sign-in" } });
  const error = await sendMail(env.EMAIL!, [email], loginCode(lang, code, url.host));
  if (!error) return done();
  await all(db, "UPDATE codes SET ok = 0, error = ? WHERE rowid = ?", error, mine.id);
  console.error("login code not sent:", error);
  return fail(502, "The mail could not be sent. Try again, or log in another way.");
}

// ---------------------------------------------------------------- /api/account

const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

/** GET /api/account is the whole account page in one answer; POST /api/account/<what> changes one thing. */
export async function accountApi(req: Request, url: URL, env: ProEnv, c: Caller, later: (p: Promise<unknown>) => void): Promise<Response> {
  const db = env.ACCOUNTS!, id = c.person.id, what = url.pathname.slice("/api/account/".length);
  if (req.method === "GET" && url.pathname === "/api/account") {
    const [[u], linked, tokens, feed, sessions, off, weekly, { rules }] = await Promise.all([
      all<{ createdAt: string; lang: Tongue | null }>(db, 'SELECT "createdAt", lang FROM user WHERE id = ?', id),
      all<{ providerId: string }>(db, 'SELECT DISTINCT "providerId" FROM account WHERE "userId" = ?', id),
      listTokens(db, id), feedOf(db, env.AUTH_SECRET!, id),
      all<{ id: string; userAgent: string | null; updatedAt: string }>(db, 'SELECT id, "userAgent", "updatedAt" FROM session WHERE "userId" = ? AND "expiresAt" > ? ORDER BY "updatedAt" DESC LIMIT 20', id, new Date().toISOString()),
      all(db, "SELECT 1 FROM mail_off WHERE user_id = ?", id),
      weeklyFor(db, id), rulesOf(env),
    ]);
    const page: AccountPage = {
      name: c.person.name, email: c.person.email, created: u?.createdAt ?? "", ways: ways(env), linked: linked.map((x) => x.providerId), tokens, feed, mails: !off.length, weekly: weekly.on || limitOf(rules, "weekly", c) !== 0 ? weekly.on : null, plan: weekly.plan, lang: u?.lang ?? null,
      sessions: sessions.map((s) => ({ id: s.id, agent: s.userAgent ?? "", seen: s.updatedAt, here: s.id === c.session })),
    };
    return done(page, c.cookies);
  }
  if (req.method === "GET" && what === "uses") return done(await usesToday(env, c, await creditsFor(env, c)), c.cookies);
  if (req.method === "GET" && what === "pro") return done(await proApi(env, url, c, "", {}, later), c.cookies);
  if (req.method === "GET" && what === "wins") return done(await myWins(db, id), c.cookies);
  if (req.method !== "POST") return fail(405, "Use POST.");
  if (!sameSite(req, url)) return fail(403, "Not from this site.");
  const b = await body(req);
  if (what.startsWith("pro-")) {
    try {
      return done(await proApi(env, url, c, what.slice(4), b, later), c.cookies);
    } catch (e) {
      if (e instanceof ProError) return fail(e.status, e.message);
      throw e;
    }
  }
  if (what === "win-send" || what === "win-withdraw") {
    try {
      return done(what === "win-send" ? await sendWin(env, c.person, b, later) : await withdrawWin(db, c.person, str(b.id)), c.cookies);
    } catch (e) {
      if (e instanceof WinError) return fail(e.status, e.message);
      throw e;
    }
  }
  switch (what) {
    case "mine-add":
      try {
        await addMine(env, c, b, storeReader(env, url.origin));
        return done();
      } catch (e) {
        if (e instanceof ListingError) return fail(e.status, e.message);
        throw e;
      }
    case "mine-pass":
      return (await passAlike(db, id, b)) ? done() : fail(400, "That could not be marked.");
    case "mine-drop":
      await dropMine(db, id, b.item);
      return done();
    case "name": {
      const name = str(b.name).replace(/\s+/g, " ").slice(0, 60);
      if (!name) return fail(400, "Give a name.");
      const { headers } = await auth(env, url.origin).api.updateUser({ headers: req.headers, body: { name }, returnHeaders: true });
      return done({ name }, headers.getSetCookie());
    }
    // real charges for an administrator's own account, and its day from the start again
    case "held":
    case "held-day":
      if (c.person.role !== "admin") return fail(404, "Not found.");
      if (what === "held") await hold(env, id, b.on === true);
      if (what === "held-day" || b.on === true) { await setUses(env, id, "all", 0); await clearSeen(env, id); await forgetRows(env, id); }
      return done({ held: what === "held" ? b.on === true : !!c.held });
    case "follow":
      return done(await changeList(db, id, cleanList(b.add), cleanList(b.drop)));
    case "mails":
      await setMails(db, id, b.on === true);
      return done({ mails: b.on === true });
    case "weekly":
      if (b.on === true && limitOf((await rulesOf(env)).rules, "weekly", c) === 0) return fail(403, takesPro((await rulesOf(env)).rules, "weekly", c) ? "This takes Pro." : "The scheduled mail is not open.");
      await setWeekly(db, id, b.on === true);
      { const { on, plan } = await weeklyFor(db, id); return done({ weekly: on, plan }); }
    case "lang": {
      if (b.lang !== "en" && b.lang !== "zh") return fail(400, "No such language.");
      await all(db, "UPDATE user SET lang = ? WHERE id = ?", b.lang, id);
      return done({ lang: b.lang });
    }
    case "token":
      try {
        return done(await makeToken(db, id, str(b.name)));
      } catch (e) {
        if (e instanceof TokenError) return fail(400, e.message);
        throw e;
      }
    case "token-revoke":
      await dropToken(db, id, str(b.id));
      return done();
    case "feed":
      return done({ feed: await feedOf(db, env.AUTH_SECRET!, id, true) });
    case "session-end":
      await all(db, 'DELETE FROM session WHERE id = ? AND "userId" = ?', str(b.id), id);
      return done();
    case "unlink":
      if (b.way !== "google" && b.way !== "github") return fail(400, "No such login.");
      // without mail a person with no other login could never get back in
      if (!ways(env).includes("email") && (await all(db, 'SELECT 1 FROM account WHERE "userId" = ? AND "providerId" <> ?', id, b.way)).length === 0) return fail(400, "This is your only way to log in.");
      await all(db, 'DELETE FROM account WHERE "userId" = ? AND "providerId" = ?', id, b.way);
      return done();
    case "delete":
      try {
        const { headers } = await auth(env, url.origin).api.deleteUser({ headers: req.headers, body: {}, returnHeaders: true });
        return done({ ok: true }, headers.getSetCookie());
      } catch (e) {
        if ((e as { body?: { code?: string } }).body?.code === "SUB_RUNS") return fail(502, "Your subscription could not be cancelled, so the account is still there. Try again in a minute.");
        if ((e as { body?: { code?: string } }).body?.code === "SESSION_EXPIRED" || (e as { body?: { code?: string } }).body?.code === "SESSION_NOT_FRESH") return fail(403, "For this, log in again first.", { again: true });
        throw e;
      }
  }
  return fail(404, "Not found.");
}
