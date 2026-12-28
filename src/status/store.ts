/**
 * The status page's own database (D1 "nichedawn-status"), apart from the site's two: it has to answer when those do not.
 * `now` has a row for each part, `days` how many checks a day had and how many of them were bad, and `incidents` one row
 * for each time a part was down or late.
 */
import { TOLD } from "./tell";
import { PARTS, step, STATUS, utcDay, type Now, type Part, type Reading, type State } from "./checks";

export interface Bound { all<T>(): Promise<{ results: T[] }> }
export interface StatusDb { prepare(sql: string): Bound & { bind(...v: unknown[]): Bound }; batch(list: Bound[]): Promise<unknown> }

export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS now (part TEXT PRIMARY KEY, state TEXT NOT NULL, since INTEGER NOT NULL, at INTEGER NOT NULL, first INTEGER)",
  "CREATE TABLE IF NOT EXISTS days (day TEXT, part TEXT, checks INTEGER NOT NULL, down INTEGER NOT NULL, late INTEGER NOT NULL, PRIMARY KEY (day, part))",
  "CREATE TABLE IF NOT EXISTS incidents (part TEXT, start INTEGER, end INTEGER, state TEXT NOT NULL, PRIMARY KEY (part, start))",
  TOLD,
];

export interface Day { day: string; part: Part; checks: number; down: number; late: number }
export interface Incident { part: Part; start: number; end: number | null; state: State }
export interface Known { now: Now[]; days: Day[]; incidents: Incident[] }

export const prepare = (db: StatusDb) => db.batch(SCHEMA.map((s) => db.prepare(s)));

/** Writes down one check. */
export async function record(db: StatusDb, seen: Reading, at: number): Promise<void> {
  const was = new Map((await db.prepare("SELECT * FROM now").all<Now>()).results.map((n) => [n.part, n]));
  const todo: Bound[] = [];
  for (const part of PARTS) {
    const s = seen[part];
    if (!s) continue;
    const c = step(part, was.get(part), s, at), n = c.now;
    todo.push(
      db.prepare("INSERT OR REPLACE INTO now (part, state, since, at, first) VALUES (?, ?, ?, ?, ?)").bind(part, n.state, n.since, n.at, n.first),
      db.prepare("INSERT INTO days (day, part, checks, down, late) VALUES (?, ?, 1, ?, ?) ON CONFLICT (day, part) DO UPDATE SET checks = checks + 1, down = down + excluded.down, late = late + excluded.late").bind(utcDay(at), part, c.down, c.late),
    );
    if (c.ends) todo.push(db.prepare("UPDATE incidents SET end = ? WHERE part = ? AND end IS NULL").bind(c.begins ?? at, part));
    if (c.begins !== null) todo.push(db.prepare("INSERT OR REPLACE INTO incidents (part, start, end, state) VALUES (?, ?, NULL, ?)").bind(part, c.begins, n.state));
  }
  if (todo.length) await db.batch(todo);
}

/** Everything the page shows. */
export async function read(db: StatusDb, at: number): Promise<Known> {
  const from = at - (STATUS.days - 1) * 86400_000;
  const [now, days, incidents] = await Promise.all([
    db.prepare("SELECT * FROM now").all<Now>(),
    db.prepare("SELECT * FROM days WHERE day >= ?").bind(utcDay(from)).all<Day>(),
    db.prepare("SELECT * FROM incidents WHERE end IS NULL OR end >= ? ORDER BY start DESC LIMIT 200").bind(from).all<Incident>(),
  ]);
  return { now: now.results, days: days.results, incidents: incidents.results };
}
