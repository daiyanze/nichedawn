/**
 * Who may use what, and how often a day: the settings of /app/admin/limits, kept in the accounts database and read by every
 * request for data. Each feature (features.ts) has one setting for people without a login, one for those with one, and one
 * for those who pay (pro.ts).
 * While the rules are off nothing is closed and nobody is stopped: uses are counted, so that the numbers can be chosen by
 * what people really do. This works on top of gate.ts: an address that belongs to no feature stays closed without a login,
 * and the account and admin addresses are not subject to any setting here. The limits per minute (limit.ts) stay as they are.
 */
import type { Caller } from "./account";
import { loginMode, type AccountsDb, type AuthEnv } from "./auth";
import { LIMITS, MINE } from "./config";
import { FEATURES } from "./features";
import { visitor } from "./limit";
import type { AdminLimits, DayOver, Feature, Holds, Limit, Limits, Rules, UsesToday } from "./me";
import { sha256 } from "./tokens";

const DAY = 86400_000;
export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const each = (of: (f: Feature) => Limits) => Object.fromEntries(FEATURES.map((f) => [f, of(f)])) as Rules["features"];

/** What holds until the administrator saves something: nobody is stopped; with LOGIN "on" all of it needs a login, without limits. */
export const unsaved = (env: AuthEnv): Rules => (loginMode(env) === "on" ? { on: true, features: each(() => ({ visitor: 0, member: null, pro: null })) } : { on: false, features: each((f) => LIMITS.first[f]) });

const isLimit = (v: unknown): v is Limit => v === null || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= LIMITS.most);
const more = (a: Limit, b: Limit) => a !== b && (a === null || (b !== null && a > b));

/** Settings as they came from the page, or what is wrong with them. */
export function readRules(v: unknown): Rules | string {
  const r = (v && typeof v === "object" ? v : {}) as { on?: unknown; features?: Record<string, { visitor?: unknown; member?: unknown; pro?: unknown }>; holds?: unknown };
  if (typeof r.on !== "boolean" || !r.features || typeof r.features !== "object") return "These settings are not complete.";
  const out = {} as Rules["features"];
  for (const f of FEATURES) {
    const x = Object.hasOwn(r.features, f) ? r.features[f] : null;
    if (!x || !isLimit(x.visitor) || !isLimit(x.member) || !isLimit(x.pro)) return `Give a whole number from 1 to ${LIMITS.most}.`;
    if (more(x.visitor, x.member)) return "Somebody with a login cannot get less than somebody without one.";
    if (more(x.member, x.pro)) return "Somebody with Pro cannot get less than somebody without it.";
    out[f] = { visitor: x.visitor, member: x.member, pro: x.pro };
  }
  // a page from before there was this setting sends none: the saved one stays (saveRules)
  if (r.holds === undefined) return { on: r.on, features: out };
  const h = (r.holds && typeof r.holds === "object" ? r.holds : {}) as { member?: unknown; pro?: unknown }, held = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= MINE.most;
  if (!held(h.member) || !held(h.pro)) return `My extensions holds a whole number from 1 to ${MINE.most}.`;
  if (h.member > h.pro) return "Somebody with Pro cannot get less than somebody without it.";
  return { on: r.on, features: out, holds: { member: h.member, pro: h.pro } };
}

/** A feature as it was saved. One saved before there was Pro starts with the first number for it, and never with less than a login gives. */
const whole = (f: Feature, saved?: Partial<Limits>): Limits => {
  const x = { ...LIMITS.first[f], ...saved };
  return saved?.pro === undefined && more(x.member, x.pro) ? { ...x, pro: x.member } : x;
};

interface Kept { rules: Rules; at: number | null; read: number }
/** Kept in memory for a few seconds, so that a request does not wait for the settings. */
const kept = new WeakMap<AccountsDb, Kept>();

/** The settings as they are now; when the database does not answer, the last ones read. */
export async function rulesOf(env: AuthEnv, now = Date.now(), fresh = false): Promise<Kept> {
  const db = env.ACCOUNTS!, had = kept.get(db);
  if (had && !fresh && now - had.read < LIMITS.cacheMs) return had;
  try {
    const row = (await all<{ value: string; at: number }>(db, "SELECT value, at FROM settings WHERE key = 'rules'"))[0];
    const first = unsaved(env);
    // a feature added after the settings were saved starts with its first setting
    const saved = row && (JSON.parse(row.value) as Rules);
    const k: Kept = { rules: saved ? { on: saved.on, features: each((f) => whole(f, saved.features[f])), ...(saved.holds && { holds: saved.holds }) } : first, at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("rules:", e);
    return had ?? { rules: unsaved(env), at: null, read: 0 };
  }
}

/** How many extensions fit on somebody's list, as it is set. */
export const holdsOf = (rules: Rules): Holds => rules.holds ?? { member: MINE.free, pro: MINE.pro };

export async function saveRules(env: AuthEnv, admin: string, rules: Rules, now = Date.now()) {
  rules = { ...rules, holds: rules.holds ?? holdsOf((await rulesOf(env, now, true)).rules) };
  const db = env.ACCOUNTS!, value = JSON.stringify(rules);
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('rules', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(value, now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'limits', ?)").bind(now, admin, rules.on ? "on" : "off"),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { rules, at: now, read: now });
}

/** 0: closed. null: as often as they like, which an administrator always may. */
export const limitOf = (rules: Rules, f: Feature, c: Caller | null): Limit => (!rules.on || c?.person.role === "admin" ? null : rules.features[f][!c ? "visitor" : c.pro ? "pro" : "member"]);
/** What is set for this person, also while the rules only count. */
export const setFor = (rules: Rules, f: Feature, who: "admin" | "pro" | "member"): Limit => (who === "admin" ? null : rules.features[f][who]);
export const closedTo = (rules: Rules, c: Caller | null): Feature[] => FEATURES.filter((f) => limitOf(rules, f, c) === 0);

/** The MCP server is closed to whoever brings no token. */
export const mcpNeedsToken = async (env: AuthEnv) => loginMode(env) !== "off" && limitOf((await rulesOf(env)).rules, "mcp", null) === 0;

/** An address as one visitor: with IPv6 one connection has a whole /64 to choose from. */
export function network(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.toLowerCase().split("::"), a = head ? head.split(":") : [], b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}

/** One use by one caller, counted before the answer is made, so that many requests at once cannot pass the limit. */
export class Use {
  private constructor(private db: AccountsDb, private table: "feature_uses" | "visitor_uses", private who: string, private day: string, private feature: Feature) {}

  static async of(req: Request, env: AuthEnv, c: Caller | null, feature: Feature, now = Date.now()) {
    const day = dayOf(now);
    return c ? new Use(env.ACCOUNTS!, "feature_uses", c.person.id, day, feature)
      : new Use(env.ACCOUNTS!, "visitor_uses", (await sha256(`${env.AUTH_SECRET}:visitor:${day}:${network(visitor(req))}`)).slice(0, 32), day, feature);
  }
  private get key() { return this.table === "feature_uses" ? "user_id" : "visitor"; }

  /** Counts it; false when `limit` uses are counted already. */
  async take(limit: Limit): Promise<boolean> {
    const rows = await all(this.db, `INSERT INTO ${this.table} (${this.key}, day, feature, n) VALUES (?1, ?2, ?3, 1)
      ON CONFLICT (${this.key}, day, feature) DO UPDATE SET n = n + 1 WHERE ?4 IS NULL OR n < ?4 RETURNING n`, this.who, this.day, this.feature, limit);
    return rows.length > 0;
  }
  /** Takes the count back: there was no answer. */
  async undo() { await all(this.db, `UPDATE ${this.table} SET n = n - 1 WHERE ${this.key} = ? AND day = ? AND feature = ? AND n > 0`, this.who, this.day, this.feature); }
}

/** The day of the counts is the UTC day: when the next one begins. */
export const nextDay = (now: number) => (Math.floor(now / DAY) + 1) * DAY;

/** The words for somebody who has used up a day's uses. */
export const overText = (limit: number) => `That was all for today: ${limit} a day. It starts again at 00:00 UTC.`;
export function dayOver(rules: Rules, feature: Feature, c: Caller | null, now = Date.now()): Response {
  const limit = limitOf(rules, feature, c) ?? 0, resets = nextDay(now);
  const { member, pro } = rules.features[feature];
  const body: DayOver = { error: overText(limit), feature, limit, resets, member: c ? null : { limit: member }, pro: c && !c.pro && more(pro, limit) ? { limit: pro } : null };
  return Response.json(body, { status: 429, headers: { "Retry-After": String(Math.ceil((resets - now) / 1000)), "Cache-Control": "no-store" } });
}

/** /api/account/uses: what one person has used today, next to what a login gives. */
export async function usesToday(env: AuthEnv, c: Caller, now = Date.now()): Promise<UsesToday> {
  const [{ rules }, rows] = await Promise.all([
    rulesOf(env, now),
    all<{ feature: string; n: number }>(env.ACCOUNTS!, "SELECT feature, n FROM feature_uses WHERE user_id = ? AND day = ?", c.person.id, dayOf(now)),
  ]);
  const features = FEATURES.map((id) => ({ id, used: rows.find((r) => r.feature === id)?.n ?? 0, limit: setFor(rules, id, c.pro ? "pro" : "member") }));
  return { features, inForce: rules.on, admin: c.person.role === "admin", pro: !!c.pro, resets: nextDay(now) };
}

/** The last day since `from` on which somebody used a feature more often than a free account may, or null. The number is the one a free account has now. */
export async function pastFree(env: AuthEnv, c: Caller, from: number, now = Date.now()): Promise<string | null> {
  const [{ rules }, rows] = await Promise.all([
    rulesOf(env, now),
    all<{ day: string; feature: Feature; n: number }>(env.ACCOUNTS!, "SELECT day, feature, n FROM feature_uses WHERE user_id = ? AND day >= ? AND n > 0 ORDER BY day DESC", c.person.id, dayOf(from)),
  ]);
  const free: Caller = { ...c, pro: null };
  return rows.find((r) => FEATURES.includes(r.feature) && more(r.n, limitOf(rules, r.feature, free)))?.day ?? null;
}

/**
 * An administrator sets how often one person has used a feature today, or takes all of today's uses back to 0. Only today's
 * count changes: the limit stays what it is for everyone. Gives what is written down in admin_log, or what is wrong.
 */
export async function setUses(env: AuthEnv, user: string, feature: unknown, n: unknown, now = Date.now()): Promise<{ log: string } | string> {
  const db = env.ACCOUNTS!, day = dayOf(now);
  if (feature === "all" && n === 0) {
    await all(db, "UPDATE feature_uses SET n = 0 WHERE user_id = ? AND day = ?", user, day);
    return { log: "user-uses:all:0" };
  }
  if (!FEATURES.includes(feature as Feature)) return "No such feature.";
  if (!Number.isInteger(n) || (n as number) < 0 || (n as number) > LIMITS.most) return `Give a whole number from 0 to ${LIMITS.most}.`;
  await all(db, "INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, day, feature) DO UPDATE SET n = excluded.n", user, day, feature, n);
  return { log: `user-uses:${feature}:${n}` };
}

/** /api/admin/limits: the settings, and what one person used in a day, for the days the counts of visitors are kept. */
export async function limitsPage(env: AuthEnv, now = Date.now()): Promise<AdminLimits> {
  const db = env.ACCOUNTS!, from = dayOf(now - (LIMITS.keepVisitorDays - 1) * DAY);
  type Row = { feature: Feature; n: number; times: number };
  const [k, visitors, members] = await Promise.all([
    rulesOf(env, now, true),
    all<Row>(db, "SELECT feature, n, count(*) AS times FROM visitor_uses WHERE day >= ? AND n > 0 GROUP BY feature, n", from),
    all<Row>(db, "SELECT x.feature, x.n, count(*) AS times FROM feature_uses x JOIN user u ON u.id = x.user_id WHERE x.day >= ? AND x.n > 0 AND coalesce(u.role, '') <> 'admin' GROUP BY x.feature, x.n", from),
  ]);
  const of = (rows: Row[], f: Feature) => rows.filter((r) => r.feature === f).map((r): [number, number] => [r.n, r.times]);
  return { rules: k.rules, at: k.at, days: LIMITS.keepVisitorDays, most: LIMITS.most, holds: holdsOf(k.rules), mostHeld: MINE.most, resets: nextDay(now), seconds: LIMITS.cacheMs / 1000, used: Object.fromEntries(FEATURES.map((f) => [f, { visitor: of(visitors, f), member: of(members, f) }])) as AdminLimits["used"] };
}

/** Once a day (the cron trigger). */
export const sweepVisitors = (db: AccountsDb, now = Date.now()) => all(db, "DELETE FROM visitor_uses WHERE day < ?", dayOf(now - (LIMITS.keepVisitorDays - 1) * DAY));
