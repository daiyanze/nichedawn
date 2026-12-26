/**
 * The admin pages' answers, /api/admin/*: only for an administrator logged in in the browser (gate.ts; the role is read
 * from D1 on every request). Every change is written down in admin_log.
 */
import { sameSite, type Caller } from "./account";
import type { AccountsDb, AuthEnv } from "./auth";
import { ADMIN, LIMITS } from "./config";
import { nearlyFull, tooManyErrors } from "./alarm";
import { FEATURES } from "./features";
import { missingTable, type Db } from "./items";
import { adminAlike, readAlikeSet, saveAlikeSet, tryAlike } from "./alikeset";
import { adminListing, readListSet, saveListSet } from "./listset";
import { adminNames, readNameSet, saveNameSet } from "./nameset";
import { readRereadSet, tooMuch } from "./reread";
import { adminReread, agesFile, saveRereadSet } from "./rereadset";
import { adminSites, readSiteSet, saveSiteSet, trySites } from "./siteset";
import { adminFew, readFewSet, saveFewSet, tryFew } from "./fewset";
import { adminPorts, countGaps, countPorts, portSetOf, readPortSet, savePortSet } from "./portset";
import type { AdminHome, AdminPipeline, AdminUser, AdminUserPage, AdminUsers, UserState } from "./me";
import { freshOf, isBehind, isJob, JOBS, runOf, RUNS_SQL, scansOf, type RunRow } from "./runs";
import { endSubs } from "./prosub";
import { isBanned } from "./tokens";
import { monitor, rangeOf } from "./traffic";
import { countOpen, handle, listRequests, reread, RequestError } from "./requests";
import { asPro, capsOf, limitsPage, nextDay, readRules, rulesOf, saveRules, setFor, setUses } from "./rules";
import { adminFree, giveAll, readTrialSet, saveTrialSet, setTrial, trialSetOf } from "./trial";
import { clearSeen } from "./seen";
import { creditsLeft } from "./credits";
import { adminPro, countPro, proDone, ProError, proUntil, saveSale, type ProEnv } from "./pro";
import { checkLink, countSponsors, handleSponsor, listSponsors, SponsorError } from "./sponsors";
import { testMail, type Read } from "./digest";
import { mailApi, MailError } from "./mailing";
import { weeklyApi } from "./weeklymail";
import { tokyoDay, type WatchEnv } from "./watch";
import { countWins, handleWin, listWins, WinError } from "./wins";
import { usage, type UsageEnv } from "./usage";
import { filterOf, visits, type VisitsEnv } from "./visits";

/** DB: the scan's database. RUN_JOBS_TOKEN: a GitHub token that may start this repository's workflows; without it there are no buttons. */
export interface AdminEnv extends AuthEnv, UsageEnv, VisitsEnv, WatchEnv, ProEnv { DB?: Db; RUN_JOBS_TOKEN?: string }

const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const done = (body: object = { ok: true }) => Response.json(body, { headers: { "Cache-Control": "no-store" } });
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/**
 * What one person reads on a usual day: the middle one of the last week's daily counts. From how many requests a day someone
 * stands out: a multiple of that, and never under a floor, so a quiet week does not make everybody odd.
 */
async function measure(db: AccountsDb, now: number) {
  const n = (await all<{ n: number }>(db, "SELECT web + token AS n FROM uses WHERE day >= ? AND day < ? ORDER BY n", dayOf(now - 7 * 86400_000), dayOf(now))).map((r) => r.n);
  const usual = n.length ? n[Math.floor((n.length - 1) / 2)] : 0;
  return { usual, odd: Math.max(ADMIN.oddAtLeast, usual * ADMIN.oddTimes) };
}

type Row = { id: string; email: string; name: string; role: string | null; banned: number | null; banExpires: string | null; created: string; ways: string | null; tokens: number; last: number | null; today: number };
const COLS = `u.id, u.email, u.name, u.role, u.banned, u."banExpires", u."createdAt" AS created,
  (SELECT group_concat(DISTINCT a."providerId") FROM account a WHERE a."userId" = u.id) AS ways,
  (SELECT count(*) FROM token t WHERE t.user_id = u.id AND t.kind = 'full') AS tokens,
  (SELECT max(x.last) FROM uses x WHERE x.user_id = u.id) AS last,
  coalesce((SELECT x.web + x.token FROM uses x WHERE x.user_id = u.id AND x.day = ?), 0) AS today`;

const stateOf = (r: Row, odd: number, now: number): UserState => (isBanned({ banned: r.banned, banExpires: r.banExpires }, now) ? "banned" : r.role === "admin" ? "admin" : r.today >= odd ? "odd" : "ok");
const user = (r: Row, odd: number, now: number): AdminUser => ({ id: r.id, email: r.email, name: r.name, ways: (r.ways ?? "").split(",").filter((w) => w === "google" || w === "github"), created: r.created, last: r.last, tokens: r.tokens, today: r.today, state: stateOf(r, odd, now) });

const SHOW: Record<string, string> = {
  all: "1",
  odd: `u.id IN (SELECT user_id FROM uses WHERE day = ? AND web + token >= ?) AND coalesce(u.role, '') <> 'admin' AND coalesce(u.banned, 0) = 0`,
  banned: "u.banned = 1",
  admin: "u.role = 'admin'",
};

/** Which people a search and a filter of the list mean. */
async function matching(db: AccountsDb, url: URL, now: number) {
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100), show = url.searchParams.get("show") ?? "all";
  const { odd } = await measure(db, now), day = dayOf(now);
  const where = `${SHOW[show] ?? "1"}${q ? " AND (instr(lower(u.email), ?) > 0 OR instr(lower(u.name), ?) > 0)" : ""}`;
  return { odd, day, where, args: [...(show === "odd" ? [day, odd] : []), ...(q ? [q, q] : [])] };
}

async function users(db: AccountsDb, url: URL, now: number, limit: number): Promise<AdminUsers> {
  const from = Math.max(0, Number(url.searchParams.get("from")) || 0), { odd, day, where, args } = await matching(db, url, now);
  const [rows, [n], [all_], [odds]] = await Promise.all([
    all<Row>(db, `SELECT ${COLS} FROM user u WHERE ${where} ORDER BY u."createdAt" DESC, u.id LIMIT ? OFFSET ?`, day, ...args, limit, from),
    all<{ n: number }>(db, `SELECT count(*) AS n FROM user u WHERE ${where}`, ...args),
    all<{ n: number }>(db, "SELECT count(*) AS n FROM user"),
    all<{ n: number }>(db, `SELECT count(*) AS n FROM user u WHERE ${SHOW.odd}`, day, odd),
  ]);
  return { users: rows.map((r) => user(r, odd, now)), found: n.n, all: all_.n, odd: odds.n };
}

async function one(env: AuthEnv, id: string, now: number): Promise<AdminUserPage | null> {
  const db = env.ACCOUNTS!, day = dayOf(now), { usual, odd } = await measure(db, now);
  const [{ rules }, [r], tokens, sessions, days, used, log, paid, credits, [seen], [tried], { set: trials }] = await Promise.all([
    rulesOf(env, now, true),
    all<Row>(db, `SELECT ${COLS} FROM user u WHERE u.id = ?`, day, id),
    all<AdminUserPage["tokenList"][number]>(db, "SELECT name, tail, used FROM token WHERE user_id = ? AND kind = 'full' ORDER BY created DESC", id),
    all<{ n: number }>(db, 'SELECT count(*) AS n FROM session WHERE "userId" = ? AND "expiresAt" > ?', id, new Date(now).toISOString()),
    all<AdminUserPage["days"][number]>(db, "SELECT day, web, token, limited FROM uses WHERE user_id = ? AND day > ? ORDER BY day", id, dayOf(now - ADMIN.userDays * 86400_000)),
    all<{ id: string; n: number; today: number }>(db, "SELECT feature AS id, sum(n) AS n, sum(CASE WHEN day = ? THEN n ELSE 0 END) AS today FROM feature_uses WHERE user_id = ? AND day > ? GROUP BY feature", day, id, dayOf(now - ADMIN.userDays * 86400_000)),
    all<AdminUserPage["log"][number]>(db, "SELECT l.at, l.what, u.email AS admin FROM admin_log l LEFT JOIN user u ON u.id = l.admin WHERE l.target = ? ORDER BY l.at DESC LIMIT 5", id),
    proUntil(db, id, now), creditsLeft(db, id, now),
    all<{ n: number }>(db, "SELECT coalesce(sum(n), 0) AS n FROM feature_uses WHERE user_id = ? AND feature = 'rows' AND day > ?", id, dayOf(now - LIMITS.monthDays * 86400_000)),
    all<{ trial: number | null }>(db, "SELECT trial FROM user WHERE id = ?", id), trialSetOf(env, now, true),
  ]);
  if (!r) return null;
  const pro = asPro({ pro: paid, trial: tried?.trial && tried.trial > now ? tried.trial : null }), past = !pro && r.role !== "admin" && !!tried?.trial && trials.after === "pay";
  const features = FEATURES.map((f) => { const x = used.find((u) => u.id === f); return { id: f, n: x?.n ?? 0, today: x?.today ?? 0, limit: setFor(rules, f, r.role === "admin" ? "admin" : pro ? "pro" : past ? "visitor" : "member") }; }).sort((a, b) => b.today - a.today || b.n - a.n);
  return { ...user(r, odd, now), usual, tokenList: tokens, sessions: sessions[0].n, days, features, inForce: rules.on, rows: { today: used.find((u) => u.id === "rows")?.today ?? 0, limit: r.role === "admin" ? null : capsOf(rules).rows[pro ? "pro" : "member"], month: seen.n, monthLimit: r.role === "admin" ? null : capsOf(rules).month[pro ? "pro" : "member"] }, pro: paid, trial: tried?.trial ?? null, past, trialDays: trials.days, credits: credits.left, resets: nextDay(now), log };
}

/** What the scan's database says; a table that is not there yet is empty. */
async function scanRows<T>(db: Db | undefined, sql: string, ...v: unknown[]): Promise<T[]> {
  if (!db) return [];
  try { return (await db.prepare(sql).bind(...v).all<T>()).results; } catch (e) { if (missingTable(e)) return []; throw e; }
}

async function pipeline(env: AdminEnv, now: number): Promise<AdminPipeline> {
  const [rows, days, [fox], open] = await Promise.all([
    scanRows<RunRow>(env.DB, RUNS_SQL, now - ADMIN.runDays * 86400_000),
    scanRows<{ day: string; ids: number; new: number; gone: number }>(env.DB, "SELECT day, ids, new, gone FROM days ORDER BY day DESC LIMIT 7"),
    scanRows<{ day: string | null }>(env.DB, "SELECT max(day) AS day FROM term_stores WHERE store = 'firefox'"),
    portSetOf(env, now).then(({ set }) => countGaps(env.DB, set)),
  ]);
  return { now, fresh: freshOf(rows, days, fox?.day ?? null, now, open), scans: scansOf(rows), days: days.map((d) => ({ day: d.day, new: d.new, gone: d.gone })).reverse(), runs: rows.map(runOf), canRun: !!env.RUN_JOBS_TOKEN };
}

async function home(env: AdminEnv, now: number): Promise<AdminHome> {
  const db = env.ACCOUNTS!, day = tokyoDay(now), week = dayOf(now - 6 * 86400_000), from = dayOf(now - (ADMIN.userDays - 1) * 86400_000);
  const [p, m, { odd }, [n], joined, requests, wins, sponsors, pro] = await Promise.all([
    pipeline(env, now), monitor(env, "24h", now), measure(db, now),
    all<{ all: number; week: number; token: number }>(db, 'SELECT (SELECT count(*) FROM user) AS "all", (SELECT count(DISTINCT user_id) FROM uses WHERE day >= ? AND web + token > 0) AS week, (SELECT count(DISTINCT user_id) FROM uses WHERE day >= ? AND token > 0) AS token', week, week),
    all<{ day: string; n: number }>(db, 'SELECT substr("createdAt", 1, 10) AS day, count(*) AS n FROM user WHERE "createdAt" >= ? GROUP BY 1', from),
    countOpen(db), countWins(db), countSponsors(db, now), countPro(db),
  ]);
  const [odds] = await all<{ n: number }>(db, `SELECT count(*) AS n FROM user u WHERE ${SHOW.odd}`, dayOf(now), odd), failing = tooManyErrors(m), full = m.quotas.filter(nearlyFull);
  return {
    now, day, fresh: p.fresh, today: p.runs.filter((r) => tokyoDay(r.started) === day).reverse(),
    site: { requests: m.requests, errors: m.errors, failing, full },
    people: { ...n, odd: odds.n, days: Array.from({ length: ADMIN.userDays }, (_, i) => dayOf(now - (ADMIN.userDays - 1 - i) * 86400_000)).map((d) => ({ day: d, n: joined.find((j) => j.day === d)?.n ?? 0 })) },
    waiting: { pipeline: p.fresh.filter(isBehind).length, monitor: (failing ? 1 : 0) + full.length, users: odds.n, requests, wins, sponsors, pro },
  };
}

/** Starts a job on GitHub, once in a while. */
async function start(env: AdminEnv, c: Caller, job: unknown, now: number): Promise<Response> {
  const db = env.ACCOUNTS!;
  if (!isJob(job)) return fail(400, "No such job.");
  if (!env.RUN_JOBS_TOKEN) return fail(400, "No key to start jobs with.");
  if ((await all(db, "SELECT at FROM admin_log WHERE what = 'run' AND target = ? AND at > ?", job, now - ADMIN.runAgainMinutes * 60_000)).length) return fail(429, "It was started a moment ago.");
  const r = await fetch(`https://api.github.com/repos/${ADMIN.repo}/actions/workflows/${JOBS[job].file}/dispatches`, {
    method: "POST", body: JSON.stringify({ ref: "main" }), signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${env.RUN_JOBS_TOKEN}`, Accept: "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": "nichedawn" },
  }).catch(() => null);
  if (!r?.ok) {
    console.error("start job:", job, r?.status, (await r?.text())?.slice(0, 200));
    return fail(502, r?.status === 401 || r?.status === 403 || r?.status === 404 ? "GitHub refused the key." : "GitHub did not answer. Try again.");
  }
  await db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'run', ?)").bind(now, c.person.id, job).all();
  return done();
}

/** A cell of a CSV file. A spreadsheet runs a cell that starts like a formula, and a name is whatever its owner typed. */
const cell = (v: unknown) => {
  const s = String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1");
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : "");

async function mailed(env: AdminEnv, c: Caller, what: string, b: Record<string, unknown>, read: Read, now: number) {
  try {
    return done(await (what.startsWith("mail-weekly") ? weeklyApi(env, c.person, what, b, read, now) : mailApi(env, c.person, what, b, now)));
  } catch (e) {
    if (e instanceof MailError) return fail(e.status, e.message);
    throw e;
  }
}

/** A step whose errors say what to tell the administrator. */
async function stepped(run: () => Promise<object>) {
  try {
    return done(await run());
  } catch (e) {
    if (e instanceof SponsorError || e instanceof ProError || e instanceof WinError) return fail(e.status, e.message);
    throw e;
  }
}

export async function adminApi(req: Request, url: URL, env: AdminEnv, c: Caller, read: Read, now = Date.now()): Promise<Response> {
  const db = env.ACCOUNTS!, what = url.pathname.slice("/api/admin/".length);
  if (req.method === "GET") {
    if (what === "home") return done(await home(env, now));
    if (what === "pipeline") return done(await pipeline(env, now));
    if (what === "monitor") return done(await monitor(env, rangeOf(url.searchParams.get("range")), now));
    if (what === "visits") return done(await visits(env, rangeOf(url.searchParams.get("range")), filterOf(url.searchParams), now));
    if (what === "usage") return done(await usage(env, rangeOf(url.searchParams.get("range")), now));
    if (what === "limits") return done(await limitsPage(env, now));
    if (what === "free") return done(await adminFree(env, now));
    if (what === "names") return done(await adminNames(env, now));
    if (what === "listing") return done(await adminListing(env, now));
    if (what === "alike") return done(await adminAlike(env, read, now));
    if (what === "few") return done(await adminFew(env, read, now));
    if (what === "reread") return done(await adminReread(env, read, now));
    if (what === "ports") return done(await adminPorts(env, now));
    if (what === "sites") return done(await adminSites(env, now));
    if (what === "requests") return done(await listRequests(db, now));
    if (what === "wins") return done(await listWins(env));
    if (what === "pro") return done(await adminPro(env, now));
    if (what === "sponsors") return done(await listSponsors(db, now));
    if (what === "sponsor-link") return stepped(() => checkLink(db, url.searchParams.get("id") ?? ""));
    if (what === "users") return done(await users(db, url, now, ADMIN.page));
    if (what === "user-ids") {
      const { where, args } = await matching(db, url, now);
      return done({ ids: (await all<{ id: string }>(db, `SELECT u.id FROM user u WHERE ${where} ORDER BY u."createdAt" DESC, u.id`, ...args)).map((r) => r.id) });
    }
    if (what === "mail" || what === "mail-one" || what === "mail-weekly") return mailed(env, c, what, Object.fromEntries(url.searchParams), read, now);
    if (what === "user") {
      const u = await one(env, url.searchParams.get("id") ?? "", now);
      return u ? done(u) : fail(404, "No such user.");
    }
    if (what === "users.csv") {
      const { users: list } = await users(db, url, now, 100_000);
      const head = ["email", "name", "logins", "created", "last_used", "tokens", "requests_today", "state"];
      const text = [head, ...list.map((u) => [u.email, u.name, u.ways.join(" "), u.created, iso(u.last), u.tokens, u.today, u.state])].map((r) => r.map(cell).join(",")).join("\r\n");
      return new Response(`\uFEFF${text}\r\n`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="nichedawn-users-${dayOf(now)}.csv"`, "Cache-Control": "no-store" } });
    }
    return fail(404, "Not found.");
  }
  if (req.method !== "POST") return fail(405, "Use POST.");
  if (!sameSite(req, url)) return fail(403, "Not from this site.");
  const b = (await req.json().catch(() => null)) as { id?: unknown; job?: unknown; reply?: unknown; feature?: unknown; n?: unknown } | null, id = typeof b?.id === "string" ? b.id : "";
  if (what === "test-mail") {
    const r = await testMail(env);
    return "error" in r ? fail(502, r.error) : done(r);
  }
  if (what.startsWith("mail-")) return mailed(env, c, what, (b ?? {}) as Record<string, unknown>, read, now);
  if (what === "limits") {
    const rules = readRules(b);
    if (typeof rules === "string") return fail(400, rules);
    await saveRules(env, c.person.id, rules, now);
    return done(await limitsPage(env, now));
  }
  // only the switches: the numbers stay as they are saved
  if (what === "switches") {
    const rules = readRules({ ...(await rulesOf(env, now, true)).rules, off: (b as { off?: unknown } | null)?.off ?? null });
    if (typeof rules === "string") return fail(400, rules);
    await saveRules(env, c.person.id, rules, now);
    return done(await limitsPage(env, now));
  }
  // ports-try: how long the lists would be, without saving anything
  if (what === "ports" || what === "ports-try") {
    const set = readPortSet(b);
    if (typeof set === "string") return fail(400, set);
    if (what === "ports-try") return done(await countPorts(env.DB, set));
    await savePortSet(env, c.person.id, set, now);
    return done(await adminPorts(env, now));
  }
  // sites-try: how long the list would be, without saving anything
  if (what === "sites" || what === "sites-try") {
    const set = readSiteSet(b);
    if (typeof set === "string") return fail(400, set);
    if (what === "sites-try") return done(await trySites(env.DB, set));
    await saveSiteSet(env, c.person.id, set, now);
    return done(await adminSites(env, now));
  }
  if (what === "free") {
    const set = readTrialSet(b);
    if (typeof set === "string") return fail(400, set);
    await saveTrialSet(env, c.person.id, set, now);
    return done(await adminFree(env, now));
  }
  if (what === "free-all") {
    const wrong = await giveAll(env, c.person.id, (b as { days?: unknown } | null)?.days, now);
    return wrong ? fail(400, wrong) : done(await adminFree(env, now));
  }
  if (what === "names") {
    const set = readNameSet(b);
    if (typeof set === "string") return fail(400, set);
    await saveNameSet(env, c.person.id, set, now);
    return done(await adminNames(env, now));
  }
  if (what === "listing") {
    const set = readListSet(b);
    if (typeof set === "string") return fail(400, set);
    await saveListSet(env, c.person.id, set, now);
    return done(await adminListing(env, now));
  }
  // alike-try: how many there would be, without saving anything
  if (what === "alike" || what === "alike-try") {
    const set = readAlikeSet(b);
    if (typeof set === "string") return fail(400, set);
    if (what === "alike-try") return done(await tryAlike(env, set, read));
    await saveAlikeSet(env, c.person.id, set, now);
    return done(await adminAlike(env, read, now));
  }
  // few-try: how many there would be, without saving anything
  if (what === "few" || what === "few-try") {
    const set = readFewSet(b);
    if (typeof set === "string") return fail(400, set);
    if (what === "few-try") return done(await tryFew(set, read));
    await saveFewSet(env, c.person.id, set, now);
    return done(await adminFew(env, read, now));
  }
  if (what === "reread") {
    const set = readRereadSet(b), wrong = typeof set === "string" ? set : tooMuch(set, await agesFile(read));
    if (typeof set === "string" || wrong) return fail(400, wrong!);
    await saveRereadSet(env, c.person.id, set, now);
    return done(await adminReread(env, read, now));
  }
  if (what.startsWith("sponsor-")) return stepped(() => handleSponsor(env, what.slice("sponsor-".length), (b ?? {}) as Record<string, unknown>, c.person.id, now));
  if (what.startsWith("win-")) return stepped(() => handleWin(env, what.slice("win-".length), (b ?? {}) as Record<string, unknown>, c.person.id, now));
  if (what === "pro-done") return stepped(() => proDone(env, id, c.person.id, now));
  if (what === "pro-sale") return stepped(() => saveSale(env, b, c.person.id, now));
  if (what === "run") return start(env, c, b?.job, now);
  if (what.startsWith("request-")) {
    try {
      const act = what.slice("request-".length);
      return done(act === "reread" ? await reread(env, id, now) : await handle(env, id, act, typeof b?.reply === "string" ? b.reply : "", c.person.id, now));
    } catch (e) {
      if (e instanceof RequestError) return fail(e.status, e.message);
      throw e;
    }
  }
  const target = (await all<{ role: string | null }>(db, "SELECT role FROM user WHERE id = ?", id))[0];
  const log = (did = what) => db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, ?, ?)").bind(now, c.person.id, did, id);
  const run = async (...sql: string[]) => {
    await db.batch([...sql.map((s) => db.prepare(s).bind(id)), log()] as unknown as D1PreparedStatement[]);
    return done((await one(env, id, now))!);
  };
  const OUT = 'DELETE FROM session WHERE "userId" = ?';
  if (!target) return fail(404, "No such user.");
  switch (what) {
    case "user-uses": {
      const r = await setUses(env, id, b?.feature, b?.n, now);
      if (typeof r === "string") return fail(400, r);
      if (b?.feature === "all") await clearSeen(env, id, now);
      await log(r.log).all();
      return done((await one(env, id, now))!);
    }
    case "user-trial": {
      const r = await setTrial(env, id, (b as { days?: unknown }).days, now);
      if (typeof r === "string") return fail(400, r);
      await log(r.log).all();
      return done((await one(env, id, now))!);
    }
    case "user-logout":
      return run(OUT);
    case "user-tokens":
      return run("DELETE FROM token WHERE user_id = ?");
    case "user-ban":
      // an administrator is taken off the list of administrators first: nobody locks the last one out by a slip
      if (target.role === "admin") return fail(400, "An administrator cannot be banned.");
      // whoever cannot come in does not go on paying
      try { await endSubs(env, id); } catch (e) { console.error("pro:", e); return fail(502, "Their subscription could not be cancelled. Try again in a minute."); }
      return run("UPDATE user SET banned = 1, \"banExpires\" = NULL WHERE id = ?", OUT);
    case "user-unban":
      return run("UPDATE user SET banned = 0, \"banExpires\" = NULL WHERE id = ?");
  }
  return fail(404, "Not found.");
}
