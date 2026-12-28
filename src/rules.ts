/**
 * Who may use what, and how often a day: the settings of /app/admin/limits, kept in the accounts database and read by every
 * request for data. Each feature (features.ts) has one setting for people without Pro, with a login or without one, and one
 * for those who pay (pro.ts) or are in their free trial (trial.ts). A third number stops nobody: up to it the money for Pro goes back (pastFree).
 * Each feature has a main switch too (off): a stopped one is there for nobody, administrators included, whatever its numbers say and
 * whether the rules are on or not. What the site then hides is in switches.ts.
 * While the rules are off nothing else is closed and nobody is stopped: uses are counted, so that the numbers can be chosen by
 * what people really do. This works on top of gate.ts: an address that belongs to no feature stays closed without a login,
 * and the account and admin addresses are not subject to any setting here. The limits per minute (limit.ts) stay as they are.
 */
import type { Caller } from "./account";
import { loginMode, type AccountsDb, type AuthEnv } from "./auth";
import { LIMITS, MINE } from "./config";
import { FEATURES } from "./features";
import { HOME } from "./home";
import { network, visitor } from "./limit";
import type { AdminLimits, Caps, CreditsLeft, DayOver, Feature, Holds, Limit, Limits, OverCredits, Rules, TrialSaid, UsesToday } from "./me";
import { sha256 } from "./tokens";
import { liveToday } from "./traffic";

const DAY = 86400_000;
export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
const each = (of: (f: Feature) => Limits) => Object.fromEntries(FEATURES.map((f) => [f, of(f)])) as Rules["features"];

/** What holds until the administrator saves something: nobody is stopped; with LOGIN "on" all of it needs a login, without limits. */
export const unsaved = (env: AuthEnv): Rules => (loginMode(env) === "on" ? { on: true, features: each(() => ({ visitor: 0, member: null, pro: null })) } : { on: false, features: each((f) => LIMITS.first[f]), off: LIMITS.off });

const isLimit = (v: unknown): v is Limit => v === null || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= LIMITS.most);
const more = (a: Limit, b: Limit) => a !== b && (a === null || (b !== null && a > b));

/** Settings as they came from the page, or what is wrong with them. */
export function readRules(v: unknown): Rules | string {
  const r = (v && typeof v === "object" ? v : {}) as { on?: unknown; off?: unknown; features?: Record<string, { visitor?: unknown; member?: unknown; pro?: unknown }>; holds?: unknown; caps?: unknown };
  if (typeof r.on !== "boolean" || !r.features || typeof r.features !== "object") return "These settings are not complete.";
  const out = {} as Rules["features"];
  for (const f of FEATURES) {
    const x = Object.hasOwn(r.features, f) ? r.features[f] : null;
    if (!x || !isLimit(x.visitor) || !isLimit(x.member) || !isLimit(x.pro)) return `Give a whole number from 1 to ${LIMITS.most}.`;
    if (more(x.visitor, x.member)) return "Money back cannot end before what everybody has without Pro.";
    if (more(x.member, x.pro)) return "Money back cannot go past what Pro gives.";
    out[f] = { visitor: x.visitor, member: x.member, pro: x.pro };
  }
  const caps = r.caps === undefined ? undefined : readCaps(r.caps);
  if (typeof caps === "string") return caps;
  const off = r.off;
  if (off !== undefined && !(Array.isArray(off) && off.every((f) => FEATURES.includes(f)))) return "These settings are not complete.";
  const rest = { ...(caps && { caps }), ...(off && { off: FEATURES.filter((f) => (off as Feature[]).includes(f)) }) };
  // a page from before there was this setting sends none: the saved one stays (saveRules)
  if (r.holds === undefined) return { on: r.on, features: out, ...rest };
  const h = (r.holds && typeof r.holds === "object" ? r.holds : {}) as { pro?: unknown };
  if (!(Number.isInteger(h.pro) && (h.pro as number) > 0 && (h.pro as number) <= MINE.most)) return `My extensions holds a whole number from 1 to ${MINE.most}.`;
  return { on: r.on, features: out, holds: { pro: h.pro as number }, ...rest };
}

function readCaps(v: unknown): Caps | string {
  const c = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, r = (c.rows && typeof c.rows === "object" ? c.rows : {}) as Record<string, unknown>;
  // a page from before there was a limit for the month, for terms or for login codes sends none
  const m = (c.month && typeof c.month === "object" ? c.month : LIMITS.caps.month) as Record<string, unknown>;
  const t = (c.terms && typeof c.terms === "object" ? c.terms : LIMITS.caps.terms) as Record<string, unknown>;
  const caps = { rows: { visitor: r.visitor, pro: r.pro }, month: { pro: m.pro }, terms: { visitor: t.visitor, pro: t.pro, network: t.network }, network: c.network, check: c.check, download: c.download, live: c.live, codes: c.codes ?? LIMITS.caps.codes } as Caps;
  const { rows, month, terms, network, check, download, live, codes } = caps;
  if (![rows.visitor, rows.pro, month.pro, terms.visitor, terms.pro, terms.network, network, check, download, live, codes].every((n) => isLimit(n) && n)) return `Give a whole number from 1 to ${LIMITS.most}.`;
  if (rows.visitor > rows.pro || terms.visitor > terms.pro) return "Somebody with Pro cannot get less than somebody without it.";
  if (month.pro < rows.pro) return `${LIMITS.monthDays} days cannot get less than one day.`;
  if (network < rows.visitor || terms.network < terms.visitor) return "One connection cannot get less than one account.";
  return caps;
}

/** A feature as it was saved. One saved before there was Pro starts with the first number for it, and never with less than the money goes back for. */
const whole = (f: Feature, saved?: Partial<Limits>): Limits => {
  const x = { ...LIMITS.first[f], ...saved };
  return saved?.pro === undefined && more(x.member, x.pro) ? { ...x, pro: x.member } : x;
};

/** unread: the settings could not be read, now or before, so nobody knows what is closed: index.ts then gives out no data. */
interface Kept { rules: Rules; at: number | null; read: number; unread?: true }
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
    const k: Kept = { rules: saved ? { on: saved.on, features: each((f) => whole(f, saved.features[f])), ...(saved.holds && { holds: saved.holds }), ...(saved.caps && { caps: saved.caps }), ...(saved.off && { off: saved.off }) } : first, at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("rules:", e);
    return had ?? { rules: unsaved(env), at: null, read: 0, unread: true };
  }
}

/** How many extensions fit on somebody's list, as it is set. */
export const holdsOf = (rules: Rules): Holds => ({ pro: rules.holds?.pro ?? MINE.pro });

/** True once the pages of the store read today for everybody together reach the day's end. It guards the store, so it holds while uses are only counted too. A count that cannot be read stops nobody. */
export async function liveSpent(env: Partial<AuthEnv>, now = Date.now()): Promise<boolean> {
  if (!env.ACCOUNTS) return false;
  const [{ rules }, read] = await Promise.all([rulesOf(env as AuthEnv, now), liveToday(env as AuthEnv, now)]);
  return read !== null && read >= capsOf(rules).live;
}

/** What nobody gets past in a day, as it is set. Caps saved before there was one of them have its first number. */
export const capsOf = (rules: Rules): Caps => ({ ...LIMITS.caps, ...rules.caps });

export async function saveRules(env: AuthEnv, admin: string, rules: Rules, now = Date.now()) {
  const had = (await rulesOf(env, now, true)).rules;
  rules = { ...rules, holds: rules.holds ?? holdsOf(had), ...((rules.caps ?? had.caps) && { caps: rules.caps ?? had.caps }), off: rules.off ?? had.off ?? [] };
  const flipped = FEATURES.filter((f) => rules.off!.includes(f) !== !!had.off?.includes(f));
  const db = env.ACCOUNTS!, value = JSON.stringify(rules);
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('rules', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(value, now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'limits', ?)").bind(now, admin, rules.on ? "on" : "off"),
    ...flipped.map((f) => db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'switch', ?)").bind(now, admin, `${f}:${rules.off!.includes(f) ? "stopped" : "started"}`)),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { rules, at: now, read: now });
}

/** Whether a feature is stopped for everybody: by its switch, or because the numbers in force leave it to nobody. */
export const isOff = (rules: Rules, f: Feature): boolean => {
  const { visitor, member, pro } = rules.features[f];
  return !!rules.off?.includes(f) || (rules.on && visitor === 0 && member === 0 && pro === 0);
};
/** The stopped features as they are now. A site without accounts has no settings. */
export const offNow = async (env: Partial<AuthEnv>): Promise<Feature[]> => {
  if (!env.ACCOUNTS || loginMode(env as AuthEnv) === "off") return [];
  const { rules } = await rulesOf(env as AuthEnv);
  return FEATURES.filter((f) => isOff(rules, f));
};

/** Whether somebody has the limits of Pro: they pay for it, or their free trial still goes (trial.ts). */
export const asPro = (c: Pick<Caller, "pro" | "trial"> | null) => !!(c?.pro || c?.trial);

/** Whether somebody with a login has no Pro and no trial (any more), and it takes Pro to go on: they have what everybody has without a login. */
export const pastTrial = (c: Pick<Caller, "pro" | "trial" | "person" | "held"> | null) => !!c && !asPro(c) && !unlimited(c);
/** A feature somebody does not have without a trial, and would have with Pro. Credits still go for it. */
export const takesPro = (rules: Rules, f: Feature, c: Caller | null) => pastTrial(c) && limitOf(rules, f, c) === 0 && setFor(rules, f, "pro") !== 0;

/** Whether nothing stops this person: an administrator, unless they turned on real charges for themselves (Caller.held). */
export const unlimited = (c: Pick<Caller, "person" | "held"> | null) => c?.person.role === "admin" && !c.held;
/** Real charges on or off for one administrator. The day begins again with them: what was used without limits would have it used up at once. */
export async function hold(env: AuthEnv, admin: string, on: boolean, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare("UPDATE user SET held = ? WHERE id = ? AND role = 'admin'").bind(on ? 1 : null, admin),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, ?, ?)").bind(now, admin, `held:${on ? "on" : "off"}`, admin),
  ] as unknown as D1PreparedStatement[]);
}
/** What an administrator read without limits is no part of the rows of the month they are now held to (monthOver): with those they would be past it from the first page. */
export const forgetRows = (env: AuthEnv, admin: string) => all(env.ACCOUNTS!, "UPDATE feature_uses SET n = 0 WHERE user_id = ? AND feature = 'rows'", admin);
const capSet = (rules: Rules, f: Feature): Limit => (f === "check" || f === "download" ? capsOf(rules)[f] : null);
/** The most uses of a feature one person gets in a day, those paid for one by one included. null: there is no such end. */
export const capOf = (rules: Rules, f: Feature, c: Caller | null): Limit => (!rules.on || unlimited(c) ? null : capSet(rules, f));
/** What is set for somebody, also while the rules only count. member: up to where the money for Pro goes back. */
export const setFor = (rules: Rules, f: Feature, who: "admin" | "pro" | "member" | "visitor"): Limit => {
  if (isOff(rules, f)) return 0;
  if (who === "admin") return null;
  const l = rules.features[f][who], cap = capSet(rules, f);
  return more(l, cap) ? cap : l;
};
/** 0: closed. null: as often as they like, which an administrator always may, unless it is stopped. */
export const limitOf = (rules: Rules, f: Feature, c: Caller | null): Limit => (isOff(rules, f) ? 0 : !rules.on || unlimited(c) ? null : setFor(rules, f, asPro(c) ? "pro" : "visitor"));
export const closedTo = (rules: Rules, c: Caller | null): Feature[] => FEATURES.filter((f) => limitOf(rules, f, c) === 0 && !takesPro(rules, f, c));

/** The MCP server is closed to whoever brings no token. */
export const mcpNeedsToken = async (env: AuthEnv) => loginMode(env) !== "off" && limitOf((await rulesOf(env)).rules, "mcp", null) === 0;

/** A statement that is ready to run. */
export type Counting = ReturnType<ReturnType<AccountsDb["prepare"]>["bind"]>;
/** Several at once: one trip to the database, and one after the other with nothing in between. Gives the rows of each. */
export const together = async (db: AccountsDb, list: Counting[]): Promise<unknown[][]> =>
  (list.length > 1 ? await db.batch(list as unknown as D1PreparedStatement[]) : [await list[0]!.all()]).map((r) => r.results as unknown[]);

/** One use by one caller, counted before the answer is made, so that many requests at once cannot pass the limit. */
export class Use {
  private constructor(private db: AccountsDb, private table: "feature_uses" | "visitor_uses", private who: string, private day: string, private feature: Feature | "rows" | "network") {}

  static async of(req: Request, env: AuthEnv, c: Caller | null, feature: Feature | "rows" | "network", now = Date.now()) {
    const day = dayOf(now);
    return c ? new Use(env.ACCOUNTS!, "feature_uses", c.person.id, day, feature)
      : new Use(env.ACCOUNTS!, "visitor_uses", (await sha256(`${env.AUTH_SECRET}:visitor:${day}:${network(visitor(req))}`)).slice(0, 32), day, feature);
  }
  private get key() { return this.table === "feature_uses" ? "user_id" : "visitor"; }

  /** Counts it, or `by` at once; false when `limit` are counted already. Those that credits paid for are not among them. also: what else is counted in the same trip. */
  async take(limit: Limit, by = 1, also: Counting[] = []): Promise<boolean> {
    if (limit === 0) return false;
    return (await together(this.db, [this.taking(limit, by), ...also]))[0]!.length > 0;
  }
  /** The statement of take: it gives a row when it was counted. when: what else has to hold, in SQL, with its values from ?6 on. */
  taking(limit: number | null, by: number, when = "1", ...v: unknown[]): Counting {
    const given = this.table === "feature_uses" ? "n - paid" : "n";
    return this.db.prepare(`INSERT INTO ${this.table} (${this.key}, day, feature, n) SELECT ?1, ?2, ?3, ?5 WHERE ${when}
      ON CONFLICT (${this.key}, day, feature) DO UPDATE SET n = n + excluded.n WHERE ?4 IS NULL OR ${given} < ?4 RETURNING n`).bind(this.who, this.day, this.feature, limit, by, ...v);
  }
  async undoPaid() { await all(this.db, "UPDATE feature_uses SET n = n - 1, paid = paid - 1 WHERE user_id = ? AND day = ? AND feature = ? AND paid > 0", this.who, this.day, this.feature); }
  /** Takes the count back: there was no answer. */
  async undo() { await all(this.db, `UPDATE ${this.table} SET n = n - 1 WHERE ${this.key} = ? AND day = ? AND feature = ? AND n > 0`, this.who, this.day, this.feature); }
}

/** Rows used up: how many there are, and until when. month: it is those of LIMITS.monthDays days. terms: it is the different terms (seen.ts). */
export interface RowsOver { limit: number; resets: number; month?: true; terms?: true }

/** Whether somebody's rows of the last LIMITS.monthDays days, today included, are used up; then until the first day on which enough of them are out of that time. */
async function monthOver(db: AccountsDb, user: string, limit: number, now: number): Promise<RowsOver | null> {
  const days = await all<{ day: string; n: number }>(db, "SELECT day, n FROM feature_uses WHERE user_id = ? AND day >= ? AND feature = 'rows' ORDER BY day", user, dayOf(now - (LIMITS.monthDays - 1) * DAY));
  let sum = days.reduce((a, d) => a + d.n, 0);
  if (sum < limit) return null;
  for (const d of days) if ((sum -= d.n) < limit) return { limit, resets: Date.parse(d.day) + LIMITS.monthDays * DAY, month: true };
  return { limit, resets: nextDay(now), month: true };
}

/** In SQL: the rows of somebody (?6) since a day (?7) are fewer than ?8, and those of today (?9) fewer than ?10. */
const MONTH_LEFT = "(SELECT coalesce(sum(n), 0) FROM feature_uses WHERE user_id = ?6 AND day >= ?7 AND feature = 'rows') < ?8";
const OWN_LEFT = "coalesce((SELECT n - paid FROM feature_uses WHERE user_id = ?6 AND day = ?9 AND feature = 'rows'), 0) < ?10";

/**
 * Counts the rows of an answer that is ready to go out. Gives what is used up already, or null: it may go.
 * The answer that crosses the line still goes, so nobody loses half a page. Accounts nobody pays for also count together by their connection, those in their trial too, so
 * that ten of them do not get ten times as much; not where the connection is not the person's own (`shared`: AI apps, feed readers).
 * `paid`: credits were taken for it, so what Pro gives holds, and the connection does not count.
 * A count that cannot be written stops nobody. All of it is one trip: what is used up is only looked for when a count was refused.
 */
export async function takeRows(req: Request, env: AuthEnv, rules: Rules, c: Caller | null, n: number, shared: boolean, now = Date.now(), paid = false): Promise<RowsOver | null> {
  if (n <= 0) return null;
  const free = !rules.on || unlimited(c), caps = capsOf(rules), pro = asPro(c) || paid, own = caps.rows[pro ? "pro" : "visitor"];
  try {
    const db = env.ACCOUNTS!, use = await Use.of(req, env, c, "rows", now);
    if (!c || free) return (await use.take(free ? null : own, n)) ? null : { limit: own, resets: nextDay(now) };
    const month = [c.person.id, dayOf(now - (LIMITS.monthDays - 1) * DAY), caps.month.pro], mine = use.taking(own, n, MONTH_LEFT, ...month);
    // the connection's goes first, while the person's own count is still what it was: it counts only what theirs will
    const net = !c.pro && !paid && !shared && (await Use.of(req, env, null, "network", now)).taking(caps.network, n, `${MONTH_LEFT} AND ${OWN_LEFT}`, ...month, dayOf(now), own);
    const [took, by] = (await together(db, net ? [net, mine] : [mine])).reverse();
    if (!took!.length) return (await monthOver(db, c.person.id, caps.month.pro, now)) ?? { limit: own, resets: nextDay(now) };
    if (by && !by.length) return { limit: caps.network, resets: nextDay(now) };
  } catch (e) {
    console.error("count:", e);
  }
  return null;
}

/** The day of the counts is the UTC day: when the next one begins. */
export const nextDay = (now: number) => (Math.floor(now / DAY) + 1) * DAY;

/** The words for somebody without a trial, for what takes Pro now. */
export const endedText = (c: Caller | null) => `${c?.past?.at ? "The free trial is over, and this takes Pro now" : "This takes Pro"}. What it costs is on ${HOME}/pricing.`;
/** The words for somebody who has used up a day's uses. */
export const overText = (limit: number) => `That was all for today: ${limit} a day. It starts again at 00:00 UTC.`;
/** The same for the rows. */
export const rowsText = ({ limit, resets, month, terms }: RowsOver) => (terms
  ? `That was all for today: the lists and pages give ${limit} different terms a day. It starts again at 00:00 UTC.`
  : month
  ? `That was all for now: the lists and pages give ${limit} extensions in ${LIMITS.monthDays} days. It goes on at 00:00 UTC on ${dayOf(resets)}.`
  : `That was all for today: the lists and pages give ${limit} extensions a day. It starts again at 00:00 UTC.`);
export function dayOver(rules: Rules, feature: Feature, c: Caller | null, now = Date.now(), credits: OverCredits | null = null, said: TrialSaid = { days: null }): Response {
  const ended = takesPro(rules, feature, c), limit = limitOf(rules, feature, c) ?? 0, cap = capOf(rules, feature, c), pro = setFor(rules, feature, "pro");
  return over({ error: ended ? endedText(c) : overText(limit), feature, limit, resets: nextDay(now), member: !c && said.days ? { limit: pro, days: said.days } : null, pro: c && !c.pro && more(pro, limit) ? { limit: pro } : null, credits, ...(ended && { ended: true }), ...(cap !== null && limit >= cap && { cap: true }) }, now);
}
/** The 429 for the uses nobody gets past. */
export function capOver(rules: Rules, feature: Feature, c: Caller | null, limit: number, now = Date.now()): Response {
  return over({ error: overText(limit), feature, limit, resets: nextDay(now), member: null, pro: null, cap: true }, now);
}
/** The 429 for rows (takeRows) or terms (takeTerms) used up. */
export function rowsOver(rules: Rules, feature: Feature, c: Caller | null, o: RowsOver, now = Date.now(), credits: OverCredits | null = null, said: TrialSaid = { days: null }): Response {
  const caps = capsOf(rules), rows = o.terms ? caps.terms : caps.rows, pro = o.month ? caps.month.pro : rows.pro;
  return over({ error: rowsText(o), feature, limit: o.limit, resets: o.resets, member: !c && said.days ? { limit: rows.pro, days: said.days } : null, pro: c && !c.pro && pro > o.limit ? { limit: pro } : null, ...(credits && { credits }), cap: true, ...(o.terms ? { terms: true } : { rows: true }), ...(o.month && { month: true }) }, now);
}
function over(body: DayOver, now: number): Response {
  const { resets, ended } = body;
  return Response.json(body, { status: 429, headers: { ...(!ended && { "Retry-After": String(Math.ceil((resets - now) / 1000)) }), "Cache-Control": "no-store" } });
}

/** /api/account/uses: what one person has used today, next to what they may. */
export async function usesToday(env: AuthEnv, c: Caller, credits: CreditsLeft, now = Date.now()): Promise<UsesToday> {
  const [{ rules }, rows] = await Promise.all([
    rulesOf(env, now),
    all<{ feature: string; n: number; paid: number }>(env.ACCOUNTS!, "SELECT feature, n, paid FROM feature_uses WHERE user_id = ? AND day = ?", c.person.id, dayOf(now)),
  ]);
  const trial = c.pro ? null : c.trial ?? null, past = rules.on && pastTrial(c);
  const of = (id: Feature) => rows.find((r) => r.feature === id), paid = (id: Feature) => of(id)?.paid ?? 0;
  const features = FEATURES.map((id) => ({ id, used: of(id)?.n ?? 0, ...(paid(id) && { paid: paid(id) }), limit: setFor(rules, id, asPro(c) || unlimited(c) ? "pro" : "visitor"), most: capSet(rules, id) }));
  return { features, inForce: rules.on, admin: unlimited(c), pro: !!c.pro, trial, ...(past && { past }), resets: nextDay(now), credits };
}

/** The last day since `from` on which somebody used a feature so often that the money for Pro no longer goes back, or null. What credits paid for is not Pro's and does not count, nor do the days of their free trial, which gave them as much. The number is Limits.member as it is now, which the pricing page shows beside those of Pro; nothing else goes by it. */
export async function pastFree(env: AuthEnv, c: Caller, from: number, now = Date.now()): Promise<string | null> {
  const [{ rules }, [u], rows] = await Promise.all([
    rulesOf(env, now),
    all<{ trial_from: number | null; trial: number | null }>(env.ACCOUNTS!, "SELECT trial_from, trial FROM user WHERE id = ?", c.person.id),
    all<{ day: string; feature: Feature; n: number }>(env.ACCOUNTS!, `SELECT day, feature, n - (SELECT count(DISTINCT s.use) FROM credit_spends s WHERE s.user_id = f.user_id AND s.feature = f.feature AND date(s.at / 1000, 'unixepoch') = f.day) AS n
      FROM feature_uses f WHERE user_id = ? AND day >= ? AND n > 0 ORDER BY day DESC`, c.person.id, dayOf(from)),
  ]);
  // of a feature stopped since then the numbers that wait still count; one left to nobody has none to go by
  const set: Rules = { ...rules, off: [] }, back = (f: Feature): Limit => (!rules.on || unlimited(c) ? null : setFor(set, f, "member"));
  const tried = (day: string) => !!u?.trial && u.trial > u.trial_from! && day >= dayOf(u.trial_from!) && day <= dayOf(u.trial);
  return rows.find((r) => !tried(r.day) && FEATURES.includes(r.feature) && !isOff(set, r.feature) && more(r.n, back(r.feature)))?.day ?? null;
}

/**
 * An administrator sets how often one person has used a feature today, or takes all of today's uses back to 0. Only today's
 * count changes: the limit stays what it is for everyone. Gives what is written down in admin_log, or what is wrong.
 */
export async function setUses(env: AuthEnv, user: string, feature: unknown, n: unknown, now = Date.now()): Promise<{ log: string } | string> {
  const db = env.ACCOUNTS!, day = dayOf(now);
  if (feature === "all" && n === 0) {
    await all(db, "UPDATE feature_uses SET n = 0, paid = 0 WHERE user_id = ? AND day = ?", user, day);
    return { log: "user-uses:all:0" };
  }
  if (!FEATURES.includes(feature as Feature)) return "No such feature.";
  if (!Number.isInteger(n) || (n as number) < 0 || (n as number) > LIMITS.most) return `Give a whole number from 0 to ${LIMITS.most}.`;
  await all(db, "INSERT INTO feature_uses (user_id, day, feature, n) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, day, feature) DO UPDATE SET n = excluded.n, paid = 0", user, day, feature, n);
  return { log: `user-uses:${feature}:${n}` };
}

/** /api/admin/limits: the settings, and what one person used in a day, for the days the counts of visitors are kept. */
export async function limitsPage(env: AuthEnv, now = Date.now()): Promise<AdminLimits> {
  const db = env.ACCOUNTS!, from = dayOf(now - (LIMITS.keepVisitorDays - 1) * DAY);
  type Row = { feature: Feature; n: number; times: number };
  const [k, visitors, members, live, [{ codes }]] = await Promise.all([
    rulesOf(env, now, true),
    all<Row>(db, "SELECT feature, n, count(*) AS times FROM visitor_uses WHERE day >= ? AND n > 0 GROUP BY feature, n", from),
    all<Row>(db, "SELECT x.feature, x.n, count(*) AS times FROM feature_uses x JOIN user u ON u.id = x.user_id WHERE x.day >= ? AND x.n > 0 AND coalesce(u.role, '') <> 'admin' GROUP BY x.feature, x.n", from),
    liveToday(env, now),
    all<{ codes: number }>(db, "SELECT count(*) AS codes FROM codes WHERE at > ?", now - DAY),
  ]);
  const mostRows = (rows: Row[], f: string) => Math.max(0, ...rows.filter((r) => (r.feature as string) === f).map((r) => r.n));
  const of = (rows: Row[], f: Feature) => rows.filter((r) => r.feature === f).map((r): [number, number] => [r.n, r.times]);
  return { rules: k.rules, at: k.at, days: LIMITS.keepVisitorDays, most: LIMITS.most, holds: holdsOf(k.rules), mostHeld: MINE.most, caps: capsOf(k.rules), rows: { visitor: mostRows(visitors, "rows"), member: mostRows(members, "rows"), network: mostRows(visitors, "network") }, live: live ?? 0, codes, resets: nextDay(now), seconds: LIMITS.cacheMs / 1000, used: Object.fromEntries(FEATURES.map((f) => [f, { visitor: of(visitors, f), member: of(members, f) }])) as AdminLimits["used"] };
}

/** Once a day (the cron trigger). */
export const sweepVisitors = (db: AccountsDb, now = Date.now()) => all(db, "DELETE FROM visitor_uses WHERE day < ?", dayOf(now - (LIMITS.keepVisitorDays - 1) * DAY));
