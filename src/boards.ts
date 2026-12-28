/**
 * The store's movements as three boards, for /store: extensions that joined the store's list, ones
 * that left it, and ones gaining users. The Worker answers /api/board from the D1 tables the daily
 * scan fills (new_items, items_gone, items, users); nothing here is a pre-built file.
 *
 * Rising compares each extension's two latest readings. The scan reads an extension launched in the
 * last 90 days about weekly and any other about monthly, so the two readings are days or weeks apart
 * and the board gives the gain a day next to the gain, to compare extensions read at different gaps.
 */
import { LIST, RISING_FLOOR } from "./config";
import { ensureTables, ItemError, missingTable, talliesOf, type Db } from "./items";

export const BOARD = {
  rows: LIST.rows,
  /** New and Gone: the windows a board can cover, in scan days */
  windows: [1, 7, 30, 90],
  /** New over a window longer than this goes by the store's creation date: the scan's own list of new ones is younger than that */
  joinedDays: 30,
  /** Rising: the latest reading is at most this many days old, and the one before it at most `risingGap` days older */
  risingDays: 8,
  risingGap: 35,
  /** Rising by rate: only extensions that had this many users at the earlier reading (a jump from 3 to 30 says little) */
  rateFloor: RISING_FLOOR,
};

export type BoardKind = "new" | "gone" | "rising" | "all";
export type RisingSort = "gain" | "rate";

/** `read`: the day the user count was read off the store page */
export interface NewRow { day: string; id: string; name: string; users: number | null; category: string | null; created: string | null; read: string }
export interface GoneRow { day: string; id: string; name: string; users: number | null; category: string | null; created: string | null; updated: string | null; read: string }
/** One extension of the whole list. `gone`: the day it was found missing from the store, unless the scan has read its page since. */
export interface AllRow {
  id: string; name: string; users: number | null; rating: number | null; ratings: number | null; category: string | null;
  created: string | null; updated: string | null; read: string; gone: string | null;
  /** the store page says it offers in-app purchases: the developer declares it, so "no" is "not declared". unknown: not read since the scan keeps it */
  iap: "yes" | "no" | "unknown";
}
export interface RisingRow {
  id: string; name: string; created: string | null;
  users: number; day: string;
  before: number; before_day: string;
  gain: number;
  /** the gain as a percentage of `before` */
  growth: number | null;
  /** users gained a day between the two readings */
  pace: number;
}

export interface Board<R> {
  kind: BoardKind;
  /** the latest scan day in the database; the windows count back from it */
  latest: string | null;
  from: string | null;
  /** how many there were in the window, before any filter */
  total: number;
  /** how many rows the window has before any filter (Gone: only extensions the scan had read have a row) */
  all: number;
  /** how many rows pass the filters */
  matched: number;
  /** the page `rows` is, from 0, and how many rows a page holds */
  page: number;
  size: number;
  order: string;
  dir: "asc" | "desc";
  /** for each column that is a list of choices, its values in the window and how many rows have each */
  facets: Record<string, [string, number][]>;
  rows: R[];
}

/** What a column of a board can be filtered by: words in it, a range of numbers or days, or one of its values. */
export type ColType = "text" | "num" | "date" | "cat";

/** The columns of each board that can be sorted and filtered, by the name the rows carry. */
export const BOARD_COLS: Record<BoardKind, Record<string, ColType>> = {
  new: { name: "text", users: "num", category: "cat", created: "date", day: "date", read: "date" },
  gone: { name: "text", users: "num", category: "cat", created: "date", updated: "date", read: "date", day: "date" },
  rising: { name: "text", users: "num", gain: "num", growth: "num", pace: "num", before_day: "date", day: "date", created: "date" },
  all: { name: "text", users: "num", rating: "num", ratings: "num", category: "cat", created: "date", updated: "date", read: "date", gone: "date", iap: "cat" },
};

/**
 * The part of a board a request asks for: the order, the page and the filters. A filter on a text column
 * is words the value holds; on a number or a day, "min..max" with either end left out (a day can be
 * given as 2026, 2026-12 or 2026-12-05); on a list of choices, the value.
 */
export interface BoardQuery {
  order?: string;
  dir?: "asc" | "desc";
  page?: number;
  size?: number;
  filter?: Record<string, string>;
}

/** The query in an address: ?order=users&dir=asc&page=2&f.name=pdf&f.users=100..5000. How many rows a page holds is not for it to say */
export function boardQuery(p: URLSearchParams): BoardQuery {
  const filter: Record<string, string> = {};
  for (const [k, v] of p) if (k.startsWith("f.") && v) filter[k.slice(2)] = v;
  return { order: p.get("order") ?? undefined, dir: p.get("dir") === "asc" ? "asc" : p.get("dir") === "desc" ? "desc" : undefined, page: Number(p.get("page")) || 0, filter };
}

const DAY = /^\d{4}(-\d{2}(-\d{2})?)?$/;

/** The SQL condition for one filter, and its values; null when the filter says nothing usable. */
function condition(col: string, type: ColType, raw: string, at: number): { sql: string; v: unknown[] } | null {
  const value = raw.trim();
  if (!value) return null;
  if (type === "text") return { sql: `instr(lower(${col}), ?${at}) > 0`, v: [value.toLowerCase()] };
  if (type === "cat") return { sql: `${col} = ?${at}`, v: [value] };
  const [lo = "", hi = ""] = value.split("..").map((x) => x.trim());
  const parts: string[] = [], v: unknown[] = [];
  const ok = (x: string) => (type === "num" ? x !== "" && Number.isFinite(Number(x)) : DAY.test(x));
  if (ok(lo)) { parts.push(`${col} >= ?${at + v.length}`); v.push(type === "num" ? Number(lo) : lo); }
  if (ok(hi)) {
    // a day given in part (2026-12) takes in the whole month or year
    parts.push(type === "num" ? `${col} <= ?${at + v.length}` : `substr(${col}, 1, ${hi.length}) <= ?${at + v.length}`);
    v.push(type === "num" ? Number(hi) : hi);
  }
  return parts.length ? { sql: parts.join(" AND "), v } : null;
}

/**
 * One page of a board's rows. `base` selects every row of the window, with the columns named as in
 * BOARD_COLS, and takes its own values as ?1..; the filters and the order are put around it. `counted` and
 * `total` are what is already known of the facets and of the number of rows in the window. `own`: the table `base` is made of
 * (as `t`, with others beside it) and the columns that table has. Ordered and filtered by those alone, the page is found in it first, and only its rows get the
 * rest; `base` then ends with its WHERE, and `only` says the same of the table by itself.
 */
async function page<R>(db: Db, kind: BoardKind, base: string, baseValues: unknown[], q: BoardQuery, order: string, tie: string, counted: Record<string, [string, number][]> = {}, total?: number, own?: { table: string; only?: string; cols: ReadonlySet<string> }) {
  const cols = BOARD_COLS[kind];
  const size = Math.max(1, Math.min(BOARD.rows, Math.floor(q.size ?? BOARD.rows)));
  const key = q.order && q.order in cols ? q.order : order;
  const dir = q.dir ?? (cols[key] === "text" ? "asc" : "desc");
  const where: string[] = [], values = [...baseValues];
  let alone = !!own?.cols.has(key);
  for (const [k, raw] of Object.entries(q.filter ?? {})) {
    const c = cols[k] && condition(k, cols[k], raw, values.length + 1);
    if (c) { where.push(c.sql); values.push(...c.v); alone &&= own!.cols.has(k); }
  }
  const cond = where.length ? where.join(" AND ") : "1";
  const only = alone && own!.only ? `${own!.only} AND ` : "";
  // with the total known, only the rows that pass the filters are counted, and none without a filter
  const [n] = total !== undefined
    ? where.length ? await all<{ total: number; matched: number }>(db, `SELECT ${total} AS total, COUNT(*) AS matched FROM ${alone ? own!.table : `(${base})`} WHERE ${only}${cond}`, ...values) : [{ total, matched: total }]
    : await all<{ total: number; matched: number | null }>(db, `SELECT COUNT(*) AS total, SUM(CASE WHEN ${cond} THEN 1 ELSE 0 END) AS matched FROM (${base})`, ...values);
  const matched = n?.matched ?? 0;
  const pages = Math.max(1, Math.ceil(matched / size));
  const at = Math.max(0, Math.min(Math.floor(q.page ?? 0), pages - 1));
  // a row with no value goes last, whichever way the column is sorted (written so that SQLite can still walk an index)
  const by = `ORDER BY ${key} ${dir === "asc" ? "ASC" : "DESC"} NULLS LAST, ${tie}`, part = `WHERE ${only}${cond} ${by} LIMIT ${size} OFFSET ${at * size}`;
  const rows = await all<R>(db, alone ? `SELECT * FROM (${base} AND t.id IN (SELECT id FROM ${own!.table} ${part})) ${by}` : `SELECT * FROM (${base}) ${part}`, ...values);
  const facets: Record<string, [string, number][]> = {};
  for (const [k, t] of Object.entries(cols))
    if (t === "cat") facets[k] = counted[k] ?? (await all<{ v: string; n: number }>(db, `SELECT ${k} AS v, COUNT(*) AS n FROM (${base}) WHERE ${k} IS NOT NULL AND ${k} != '' GROUP BY ${k} ORDER BY n DESC, v LIMIT 200`, ...baseValues)).map((x) => [x.v, x.n]);
  return { all: n?.total ?? 0, matched, page: at, size, order: key, dir, facets, rows };
}

const all = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
/** `day` moved by `n` days. */
export const shift = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const latestDay = async (db: Db) => (await all<{ day: string | null }>(db, "SELECT MAX(day) AS day FROM days"))[0]?.day ?? null;
const none = <R>(kind: BoardKind, latest: string | null): Board<R> => ({ kind, latest, from: null, total: 0, all: 0, matched: 0, page: 0, size: BOARD.rows, order: "", dir: "desc", facets: {}, rows: [] });

/** Extensions that joined the store's list in the last `days` scan days, the ones with most users first. */
export async function newBoard(db: Db, days: number, q: BoardQuery = {}): Promise<Board<NewRow>> {
  const latest = await latestDay(db);
  if (!latest) return none("new", latest);
  const from = shift(latest, 1 - days);
  if (days > BOARD.joinedDays) {
    // launched in the window by the store's own date, and still listed (an extension read since it went missing counts as listed)
    const base = `SELECT i.created AS day, i.id, i.name, i.users, i.category, i.created, i.read
      FROM items i WHERE i.created >= ?1 AND NOT EXISTS (SELECT 1 FROM items_gone g WHERE g.id = i.id AND g.day >= i.read)`;
    const rest = await page<NewRow>(db, "new", base, [from], q, "users", "day DESC, id");
    return { kind: "new", latest, from, total: rest.all, ...rest };
  }
  // the count on the listing page when it joined, or a later one if the scan has read it again
  const base = `SELECT n.day, n.id, COALESCE(i.name, n.name) AS name, COALESCE(i.users, n.users) AS users, n.category, n.created,
      CASE WHEN i.users IS NOT NULL THEN i.read ELSE n.day END AS read
    FROM new_items n LEFT JOIN items i ON i.id = n.id WHERE n.day >= ?1`;
  const rest = await page<NewRow>(db, "new", base, [from], q, "users", "day DESC, id");
  return { kind: "new", latest, from, total: rest.all, ...rest };
}

/** Extensions missing from the store's list since a day in the window, biggest first. Only ones the scan had read have a name to show. */
export async function goneBoard(db: Db, days: number, q: BoardQuery = {}): Promise<Board<GoneRow>> {
  const latest = await latestDay(db);
  if (!latest) return none("gone", latest);
  const from = shift(latest, 1 - days);
  const [n] = await all<{ n: number }>(db, "SELECT COUNT(*) AS n FROM items_gone WHERE day >= ?1", from);
  // read <= day: an extension the scan has read since is listed again
  const base = `SELECT g.day, g.id, i.name, i.users, i.category, i.created, i.updated, i.read
    FROM items_gone g JOIN items i ON i.id = g.id WHERE g.day >= ?1 AND i.read <= g.day`;
  const rest = await page<GoneRow>(db, "gone", base, [from], q, "users", "day DESC, id");
  return { kind: "gone", latest, from, total: n?.n ?? 0, ...rest };
}

/** The columns of `rising` in both ways of making it: `a` is the latest reading and `b` the one before it. */
const ROSE = `a.users - b.users AS gain, ROUND(100.0 * (a.users - b.users) / b.users, 1) AS growth, ROUND((a.users - b.users) / (julianday(a.day) - julianday(b.day)), 1) AS pace`;
const RISING = (from: string) => `FROM users a JOIN users b ON b.id = a.id AND b.day = (SELECT MAX(day) FROM users WHERE id = a.id AND day < a.day)
    WHERE a.day >= ${from} AND a.day = (SELECT MAX(day) FROM users WHERE id = a.id) AND a.users > b.users AND julianday(a.day) - julianday(b.day) <= ${BOARD.risingGap}`;
/**
 * SQL that works out risingBoard once a day, after the readings and TALLY_SQL: comparing the two latest readings of every extension took D1 almost two seconds,
 * for every page. Only what changed is written. How many there are goes to tallies, which also says that the table is there to be read.
 */
export const RISING_SQL = `
INSERT INTO rising (id, users, day, before, before_day, gain, growth, pace) SELECT a.id, a.users, a.day, b.users, b.day, ${ROSE} ${RISING(`date((SELECT MAX(day) FROM days), '${1 - BOARD.risingDays} days')`)}
  ON CONFLICT (id) DO UPDATE SET users = excluded.users, day = excluded.day, before = excluded.before, before_day = excluded.before_day, gain = excluded.gain, growth = excluded.growth, pace = excluded.pace
  WHERE users <> excluded.users OR day <> excluded.day OR before <> excluded.before OR before_day <> excluded.before_day;
DELETE FROM rising WHERE day < date((SELECT MAX(day) FROM days), '${1 - BOARD.risingDays} days') OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = rising.id AND u.day = rising.day AND u.users = rising.users)
  OR EXISTS (SELECT 1 FROM users u WHERE u.id = rising.id AND u.day > rising.day);
INSERT OR REPLACE INTO tallies (what, value, n) SELECT 'rising', 'gain', count(*) FROM rising UNION ALL SELECT 'rising', 'rate', count(*) FROM rising WHERE before >= ${BOARD.rateFloor};
`;
const ROSE_OWN = ["users", "gain", "growth", "pace", "before_day", "day"];

/** Extensions whose latest reading is above the one before it: by users gained, or by how many times over (from BOARD.rateFloor users up). */
export async function risingBoard(db: Db, sort: RisingSort, q: BoardQuery = {}): Promise<Board<RisingRow>> {
  const [latest, known] = await Promise.all([latestDay(db), talliesOf(db)]);
  if (!latest) return none("rising", latest);
  const from = shift(latest, 1 - BOARD.risingDays), order = sort === "rate" ? "growth" : "gain", total = known?.rising?.[sort];
  const only = sort === "rate" ? `before >= ${BOARD.rateFloor}` : "1";
  // before the first scan that works it out: from the readings themselves
  const table = total !== undefined ? "rising" : `(SELECT a.id, a.users, a.day, b.users AS before, b.day AS before_day, ${ROSE} ${RISING("?1")})`;
  const base = `SELECT t.id, COALESCE(i.name, t.id) AS name, i.created, t.users, t.day, t.before, t.before_day, t.gain, t.growth, t.pace
    FROM ${table} t LEFT JOIN items i ON i.id = t.id WHERE ${only}`;
  const rest = total !== undefined ? await page<RisingRow>(db, "rising", base, [], q, order, "id", {}, total, { table, only, cols: new Set(ROSE_OWN) }) : await page<RisingRow>(db, "rising", base, [from], q, order, "id");
  return { kind: "rising", latest, from, total: rest.all, ...rest };
}

const OWN = { table: "items", cols: new Set(["name", "users", "rating", "ratings", "category", "created", "updated", "read"]) };
/**
 * Every extension the scan has read, biggest first: the whole list, to sort and filter. It is the `items` table,
 * with the day an extension went missing from the store next to it.
 */
export async function allBoard(db: Db, q: BoardQuery = {}): Promise<Board<AllRow>> {
  const [latest, known] = await Promise.all([latestDay(db), talliesOf(db)]);
  // without the scan's counts: counted from its own small table, since over the whole list it would be looked up once for every extension of the store
  const marks = () => all<{ yes: number | null; no: number | null; store: number }>(db, "SELECT SUM(iap = 1) AS yes, SUM(iap = 0) AS no, (SELECT COUNT(*) FROM items) AS store FROM iap");
  // deployed before the first scan that keeps it: made empty
  const [m] = known ? [{ yes: known.iap?.yes ?? 0, no: known.iap?.no ?? 0, store: known.store?.[""] ?? 0 }]
    : await marks().catch(async (e) => { if (!missingTable(e)) throw e; await ensureTables(db); return marks(); });
  const yes = m.yes ?? 0, no = m.no ?? 0, iap = ([["yes", yes], ["no", no], ["unknown", Math.max(0, m.store - yes - no)]] as [string, number][]).filter(([, n]) => n);
  const category = Object.entries(known?.category ?? {}).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  // g.day >= t.read: an extension the scan has read since it went missing is listed again
  const base = `SELECT t.id, t.name, t.users, t.rating, t.ratings, t.category, t.created, t.updated, t.read, g.day AS gone,
      CASE p.iap WHEN 1 THEN 'yes' WHEN 0 THEN 'no' ELSE 'unknown' END AS iap
    FROM items t LEFT JOIN items_gone g ON g.id = t.id AND g.day >= t.read LEFT JOIN iap p ON p.id = t.id WHERE 1`;
  const rest = await page<AllRow>(db, "all", base, [], q, "users", "id", known ? { iap, category } : { iap }, known ? m.store : undefined, OWN);
  return { kind: "all", latest, from: null, total: rest.all, ...rest };
}

/** The board a request asks for. */
export function board(db: Db, kind: string, days: string, sort: string, q: BoardQuery = {}): Promise<Board<NewRow | GoneRow | RisingRow | AllRow>> {
  const d = Number(days || BOARD.windows[1]);
  if (kind === "all") return allBoard(db, q);
  if (kind === "rising") return risingBoard(db, sort === "rate" ? "rate" : "gain", q);
  if (!BOARD.windows.includes(d)) throw new ItemError(`The window is ${BOARD.windows.join(", ")} days.`);
  if (kind === "new") return newBoard(db, d, q);
  if (kind === "gone") return goneBoard(db, d, q);
  throw new ItemError("The board is new, gone, rising or all.");
}
