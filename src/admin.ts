/**
 * The admin pages' answers, /api/admin/*: only for an administrator logged in in the browser (gate.ts; the role is read
 * from D1 on every request). Every change is written down in admin_log.
 */
import { sameSite, type Caller } from "./account";
import type { AccountsDb, AuthEnv } from "./auth";
import { ADMIN } from "./config";
import type { AdminUser, AdminUserPage, AdminUsers, UserState } from "./me";
import { isBanned } from "./tokens";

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

async function users(db: AccountsDb, url: URL, now: number, limit: number): Promise<AdminUsers> {
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100), show = url.searchParams.get("show") ?? "all", from = Math.max(0, Number(url.searchParams.get("from")) || 0);
  const { odd } = await measure(db, now), day = dayOf(now);
  const where = `${SHOW[show] ?? "1"}${q ? " AND (instr(lower(u.email), ?) > 0 OR instr(lower(u.name), ?) > 0)" : ""}`;
  const args = [...(show === "odd" ? [day, odd] : []), ...(q ? [q, q] : [])];
  const [rows, [n], [all_], [odds]] = await Promise.all([
    all<Row>(db, `SELECT ${COLS} FROM user u WHERE ${where} ORDER BY u."createdAt" DESC, u.id LIMIT ? OFFSET ?`, day, ...args, limit, from),
    all<{ n: number }>(db, `SELECT count(*) AS n FROM user u WHERE ${where}`, ...args),
    all<{ n: number }>(db, "SELECT count(*) AS n FROM user"),
    all<{ n: number }>(db, `SELECT count(*) AS n FROM user u WHERE ${SHOW.odd}`, day, odd),
  ]);
  return { users: rows.map((r) => user(r, odd, now)), found: n.n, all: all_.n, odd: odds.n };
}

async function one(db: AccountsDb, id: string, now: number): Promise<AdminUserPage | null> {
  const day = dayOf(now), { usual, odd } = await measure(db, now);
  const [[r], tokens, sessions, days, log] = await Promise.all([
    all<Row>(db, `SELECT ${COLS} FROM user u WHERE u.id = ?`, day, id),
    all<AdminUserPage["tokenList"][number]>(db, "SELECT name, tail, used FROM token WHERE user_id = ? AND kind = 'full' ORDER BY created DESC", id),
    all<{ n: number }>(db, 'SELECT count(*) AS n FROM session WHERE "userId" = ? AND "expiresAt" > ?', id, new Date(now).toISOString()),
    all<AdminUserPage["days"][number]>(db, "SELECT day, web, token, limited FROM uses WHERE user_id = ? AND day > ? ORDER BY day", id, dayOf(now - ADMIN.userDays * 86400_000)),
    all<AdminUserPage["log"][number]>(db, "SELECT l.at, l.what, u.email AS admin FROM admin_log l LEFT JOIN user u ON u.id = l.admin WHERE l.target = ? ORDER BY l.at DESC LIMIT 5", id),
  ]);
  return r ? { ...user(r, odd, now), usual, tokenList: tokens, sessions: sessions[0].n, days, log } : null;
}

/** A cell of a CSV file. A spreadsheet runs a cell that starts like a formula, and a name is whatever its owner typed. */
const cell = (v: unknown) => {
  const s = String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1");
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : "");

export async function adminApi(req: Request, url: URL, env: AuthEnv, c: Caller, now = Date.now()): Promise<Response> {
  const db = env.ACCOUNTS!, what = url.pathname.slice("/api/admin/".length);
  if (req.method === "GET") {
    if (what === "users") return done(await users(db, url, now, ADMIN.page));
    if (what === "user") {
      const u = await one(db, url.searchParams.get("id") ?? "", now);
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
  const b = (await req.json().catch(() => null)) as { id?: unknown } | null, id = typeof b?.id === "string" ? b.id : "";
  const target = (await all<{ role: string | null }>(db, "SELECT role FROM user WHERE id = ?", id))[0];
  const log = () => db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, ?, ?)").bind(now, c.person.id, what, id);
  const run = async (...sql: string[]) => {
    await db.batch([...sql.map((s) => db.prepare(s).bind(id)), log()] as unknown as D1PreparedStatement[]);
    return done((await one(db, id, now))!);
  };
  const OUT = 'DELETE FROM session WHERE "userId" = ?';
  if (!target) return fail(404, "No such user.");
  switch (what) {
    case "user-logout":
      return run(OUT);
    case "user-tokens":
      return run("DELETE FROM token WHERE user_id = ?");
    case "user-ban":
      // an administrator is taken off the list of administrators first: nobody locks the last one out by a slip
      if (target.role === "admin") return fail(400, "An administrator cannot be banned.");
      return run("UPDATE user SET banned = 1, \"banExpires\" = NULL WHERE id = ?", OUT);
    case "user-unban":
      return run("UPDATE user SET banned = 0, \"banExpires\" = NULL WHERE id = ?");
  }
  return fail(404, "Not found.");
}
