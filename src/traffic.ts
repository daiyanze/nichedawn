/**
 * How the site is doing: the Worker counts its own answers and writes the counts to the accounts database, a few seconds'
 * worth at a time. Counts by the hour (table traffic) and errors by address and message (table errors); never who asked.
 * The monitoring page and the daily alarm read them back here. Nothing in this file may break an answer: a count that
 * cannot be written is lost, and the site goes on.
 */
import { alarm, tooManyErrors } from "./alarm";
import type { AccountsDb } from "./auth";
import { TRAFFIC } from "./config";
import { HOME } from "./home";
import { missingTable, type Db } from "./items";
import type { AdminMonitor, MonitorRange } from "./me";

const HOUR = 3600_000, DAY = 86400_000;
interface Env { ACCOUNTS?: AccountsDb; DB?: Db }
type Wait = Pick<ExecutionContext, "waitUntil">;
interface Fault { path: string; message: string; n: number; last: number }

/** Counts kept in memory until the next write. */
class Tally {
  private counts = new Map<string, number>();
  private faults = new Map<string, Fault>();
  private since = 0;
  constructor(private db: AccountsDb) {}

  add(what: string, n = 1, now = Date.now()) {
    const key = `${Math.floor(now / HOUR)} ${what}`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + n);
  }
  fault(path: string, message: string, now = Date.now()) {
    const day = new Date(now).toISOString().slice(0, 10), key = `${day} ${path} ${message}`, had = this.faults.get(key);
    this.faults.set(key, { path, message, n: (had?.n ?? 0) + 1, last: now });
  }
  /** Writes in a moment, together with what the next requests add. A write whose request was cut off is not waited for. */
  later(ctx: Wait) {
    if (Date.now() - this.since < TRAFFIC.flushMs + 30_000) return;
    this.since = Date.now();
    ctx.waitUntil(new Promise((r) => setTimeout(r, TRAFFIC.flushMs)).then(() => this.flush()).catch((e) => console.error("traffic:", e)));
  }
  async flush() {
    const counts = [...this.counts], faults = [...this.faults];
    this.counts.clear();
    this.faults.clear();
    this.since = 0;
    for (let i = 0; i < counts.length; i += 30) {
      const part = counts.slice(i, i + 30);
      await this.db.prepare(`INSERT INTO traffic (hour, what, n) VALUES ${part.map(() => "(?, ?, ?)").join(", ")} ON CONFLICT (hour, what) DO UPDATE SET n = n + excluded.n`)
        .bind(...part.flatMap(([k, n]) => { const at = k.indexOf(" "); return [Number(k.slice(0, at)), k.slice(at + 1), n]; })).all();
    }
    for (const [k, f] of faults.slice(0, TRAFFIC.faultsPerWrite))
      await this.db.prepare("INSERT INTO errors (day, path, message, n, last) VALUES (?, ?, ?, ?, ?) ON CONFLICT (day, path, message) DO UPDATE SET n = n + excluded.n, last = excluded.last").bind(k.slice(0, 10), f.path, f.message, f.n, f.last).all();
  }
}

const tallies = new WeakMap<AccountsDb, Tally>();
/** The counts of this Worker; null on a copy without an accounts database. */
export function tally(env: Env): Tally | null {
  if (!env.ACCOUNTS) return null;
  let t = tallies.get(env.ACCOUNTS);
  if (!t) tallies.set(env.ACCOUNTS, (t = new Tally(env.ACCOUNTS)));
  return t;
}

type Bound = ReturnType<ReturnType<Db["prepare"]>["bind"]>;
type Answer = { results: unknown[] };
/**
 * Queries asked for at the same moment go to D1 together (batch): it answers them one after the other anyway, and each trip takes some of what it can do in a
 * second. Only what reads: where a table is not there yet, the others are asked again by themselves.
 */
export function gathered(db: Db): (sql: string, b: Bound) => Promise<Answer> {
  const batch = (db as Partial<Pick<D1Database, "batch">>).batch?.bind(db);
  let waiting: { b: Bound; yes: (a: Answer) => void; no: (e: unknown) => void }[] = [];
  const send = async () => {
    const list = waiting;
    waiting = [];
    if (list.length === 1) return void list[0]!.b.all<unknown>().then(list[0]!.yes, list[0]!.no);
    try {
      const out = await batch!(list.map((x) => x.b) as unknown as D1PreparedStatement[]);
      list.forEach((x, i) => x.yes(out[i]!));
    } catch (e) {
      if (missingTable(e)) for (const x of list) x.b.all<unknown>().then(x.yes, x.no);
      else for (const x of list) x.no(e);
    }
  };
  return (sql, b) => (!batch || !/^\s*(SELECT|WITH)\b/i.test(sql) ? b.all<unknown>() : new Promise((yes, no) => { if (waiting.push({ b, yes, no }) === 1) queueMicrotask(send); }));
}

/** The scan's database, with the time and the rows of every query counted. */
function metered(db: Db, t: Tally): Db {
  const ask = gathered(db);
  return { prepare: (sql) => { const s = db.prepare(sql); return { bind: (...v) => { const b = s.bind(...v); return { async all<T>() {
    const out = (await ask(sql, b)) as { results: T[] }, m = (out as { meta?: { duration?: number; rows_read?: number } }).meta, ms = m?.duration;
    if (typeof ms === "number") { t.add("db"); t.add("dbms", Math.max(1, Math.round(ms))); t.add(`db<${TRAFFIC.steps.find((x) => ms <= x) ?? "more"}`); }
    if (m?.rows_read) t.add("rows", m.rows_read);
    return out;
  } }; } }; } };
}

/** The first two parts of an address: enough to know what broke, and no ids or search words. */
const place = (path: string) => path.split("/").slice(0, 3).join("/").slice(0, 60);
/** An error's words without what belongs to one request: addresses, ids, long numbers. */
export const plain = (message: string) => message.replace(/\S+@\S+/g, "…").replace(/\b[a-p]{32}\b/g, "…").replace(/\b(?=\w*\d)\w{16,}\b/g, "…").replace(/\s+/g, " ").trim().slice(0, 160) || "Unknown error";

/** Answers a request through `handle` and counts how it went. */
export async function counted<E extends Env>(req: Request, env: E, ctx: Wait, handle: (env: E) => Promise<Response>): Promise<Response> {
  const t = tally(env);
  if (!t) return handle(env);
  const path = new URL(req.url).pathname, broke = (message: string) => { t.add("error"); t.fault(place(path), plain(message)); };
  t.add("all");
  try {
    const r = await handle(env.DB ? { ...env, DB: metered(env.DB, t) } : env);
    if (r.status === 429) t.add("limited");
    if (r.ok && path === "/api/auth/code") t.add("mail");
    if (r.status >= 500) {
      const said = r.headers.get("Content-Type")?.includes("json") ? r.clone().json().then((b) => String((b as { error?: unknown }).error ?? "")).catch(() => "") : Promise.resolve("");
      ctx.waitUntil(said.then((s) => { broke(s || `HTTP ${r.status}`); t.later(ctx); }));
    }
    return r;
  } catch (e) {
    broke(String((e as Error)?.message ?? e));
    throw e;
  } finally {
    t.later(ctx);
  }
}

/** How many pages of the store were read for people since the day (UTC) began, or null when the counts cannot be read. The last few seconds are missing. */
export async function liveToday(env: Env, now = Date.now()): Promise<number | null> {
  try {
    const { results: [r] } = await env.ACCOUNTS!.prepare("SELECT coalesce(sum(n), 0) AS n FROM traffic WHERE hour >= ? AND what = 'live'").bind(Math.floor(now / DAY) * 24).all<{ n: number }>();
    return r.n;
  } catch (e) {
    console.error("live reads:", e);
    return null;
  }
}

/** Old counts and errors out, once a day. */
export const sweepTraffic = (db: AccountsDb, now = Date.now()) => Promise.all([
  db.prepare("DELETE FROM traffic WHERE hour < ?").bind(Math.floor((now - TRAFFIC.keepDays * DAY) / HOUR)).all(),
  db.prepare("DELETE FROM errors WHERE day < ?").bind(new Date(now - TRAFFIC.keepDays * DAY).toISOString().slice(0, 10)).all(),
]);

// ---------------------------------------------------------------- reading it back

/** A range's length and the width of one point of its chart, in hours. */
const RANGES: Record<MonitorRange, [hours: number, step: number]> = { "24h": [24, 1], "7d": [168, 6], "30d": [720, 24] };
/** A range's points, in hours: how many hours, how many to a point, and the first one. */
export function spanOf(range: MonitorRange, now: number) {
  const [hours, step] = RANGES[range];
  return { hours, step, first: Math.floor(now / HOUR) - hours + 1 };
}
export const rangeOf = (s: string | null): MonitorRange => (s && Object.hasOwn(RANGES, s) ? (s as MonitorRange) : "24h");

type Row = { hour: number; what: string; n: number };
const sum = (rows: Row[], what: string) => rows.reduce((s, r) => (r.what === what ? s + r.n : s), 0);

/** The time that all but one in a hundred queries stay under; null when that is past the last step or there were none. */
export function slowest(rows: Row[]): number | null {
  const all = sum(rows, "db");
  let seen = 0;
  for (const s of TRAFFIC.steps) if (all && (seen += sum(rows, `db<${s}`)) >= all * 0.99) return s;
  return null;
}

/** Size in bytes, as D1 says it with any answer. */
async function sizeOf(db: Db | AccountsDb | undefined): Promise<number> {
  const r = await (db as Db | undefined)?.prepare("SELECT 1 AS one").bind().all().catch(() => null);
  return (r as { meta?: { size_after?: number } } | null | undefined)?.meta?.size_after ?? 0;
}

/** This month's use of what the plans include. Months are UTC, as the bills count them. */
async function quotas(env: Env, now: number): Promise<AdminMonitor["quotas"]> {
  const month = Date.parse(`${new Date(now).toISOString().slice(0, 7)}-01`);
  const [rows, a, b] = await Promise.all([
    env.ACCOUNTS!.prepare("SELECT 0 AS hour, what, sum(n) AS n FROM traffic WHERE hour >= ? AND what IN ('all', 'rows', 'mail') GROUP BY what UNION ALL SELECT 0, 'mail', count(*) FROM mail_to WHERE at >= ? AND state IN ('sent', 'unsure')").bind(month / HOUR, month).all<Row>(),
    sizeOf(env.DB), sizeOf(env.ACCOUNTS),
  ]);
  const used = { size: a + b, mail: sum(rows.results, "mail"), rows: sum(rows.results, "rows"), requests: sum(rows.results, "all") };
  return (Object.keys(used) as (keyof typeof used)[]).map((id) => ({ id, used: used[id], of: TRAFFIC.included[id] })).sort((x, y) => y.used / y.of - x.used / x.of);
}

export async function monitor(env: Env, range: MonitorRange, now = Date.now()): Promise<AdminMonitor> {
  const db = env.ACCOUNTS!, { hours, step, first } = spanOf(range, now), last = first + hours - 1, from = first * HOUR;
  const [rows, faults, one, begun, quota] = await Promise.all([
    db.prepare("SELECT hour, what, n FROM traffic WHERE hour >= ?").bind(first).all<Row>(),
    db.prepare("SELECT path, message, sum(n) AS n, max(last) AS last FROM errors WHERE last >= ? GROUP BY path, message ORDER BY last DESC LIMIT 10").bind(from).all<Fault>(),
    db.prepare("SELECT max(n) AS n FROM (SELECT sum(limited) AS n FROM uses WHERE day >= ? GROUP BY user_id)").bind(new Date(from).toISOString().slice(0, 10)).all<{ n: number | null }>(),
    db.prepare("SELECT min(hour) AS hour FROM traffic").bind().all<{ hour: number | null }>(),
    quotas(env, now),
  ]);
  const all = rows.results, points = Array.from({ length: hours / step }, (_, i) => {
    const mine = all.filter((r) => Math.floor((r.hour - first) / step) === i), queries = sum(mine, "db");
    return { at: (first + i * step) * HOUR, requests: sum(mine, "all"), errors: sum(mine, "error"), limited: sum(mine, "limited"), db: queries ? sum(mine, "dbms") / queries : 0 };
  });
  const queries = sum(all, "db"), limited = sum(all, "limited"), since = begun.results[0]?.hour;
  return {
    now, range, step: step * HOUR, points, since: since ? since * HOUR : null,
    requests: sum(all, "all"), errors: sum(all, "error"), limited, oneLimited: Math.min(limited, one.results[0]?.n ?? 0),
    db: queries ? { ms: sum(all, "dbms") / queries, slow: slowest(all) } : null,
    // the check stops asking the store for a while each time the store says to wait: count the last two hours
    store: all.filter((r) => r.what === "store" && r.hour >= last - 1).reduce((s, r) => s + r.n, 0),
    faults: faults.results, quotas: quota,
  };
}

/** The hour that just ended, when it is the first one with many errors: the daily mail is up to a day away. What goes on after that is not told each hour. */
export async function hourAlarm(db: AccountsDb, now = Date.now()): Promise<ReturnType<typeof alarm>> {
  const ended = Math.floor(now / HOUR) - 1, rows = (await db.prepare("SELECT hour, what, n FROM traffic WHERE hour IN (?, ?) AND what IN ('all', 'error')").bind(ended, ended - 1).all<{ hour: number; what: string; n: number }>()).results;
  const of = (hour: number) => { const n = (what: string) => rows.find((r) => r.hour === hour && r.what === what)?.n ?? 0; return { requests: n("all"), errors: n("error") }; };
  const it = of(ended);
  if (!tooManyErrors(it) || tooManyErrors(of(ended - 1))) return null;
  const [last] = (await db.prepare("SELECT path, message FROM errors WHERE last >= ? ORDER BY last DESC LIMIT 1").bind(ended * HOUR).all<{ path: string; message: string }>()).results;
  return { title: "Many requests fail", text: `${it.errors} of ${it.requests} requests failed in the last hour, most recently: ${last?.message ?? "unknown"} (${last?.path ?? "?"}).`, action: { label: "Open monitoring", href: `${HOME}/app/admin/monitor` } };
}
