/**
 * The conditions of Port gaps as an administrator sets them on /app/admin/ports, kept in the accounts database (settings, key "ports").
 * The daily jobs keep more than the lists show, so a change holds at the next look: nothing is read or compared again.
 * What is not here is not a matter of taste: what Chrome cannot do (portins.ts) and the restricted categories (OFF_LIMITS).
 */
import type { AccountsDb, AuthEnv } from "./auth";
import { LIMITS, PORT_SET } from "./config";
import { missingTable, type Db } from "./items";
import type { AdminPorts, PortCounts, PortSet } from "./me";
import { readPortIns } from "./portins";
import { ports } from "./stores";

const all = async <T>(db: AccountsDb, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;

/** `at`: when they were saved, null when they never were. It also names the lists kept in the Worker, so a change makes new ones. */
interface Kept { set: PortSet; at: number | null; read: number }
/** Kept in memory for a few seconds, so that a request does not wait for the settings. */
const kept = new WeakMap<AccountsDb, Kept>();

/** The conditions as they are now; when the database does not answer, the last ones read. A site without accounts has the first ones. */
export async function portSetOf(env: Partial<AuthEnv>, now = Date.now(), fresh = false): Promise<Kept> {
  const db = env.ACCOUNTS, first = { set: PORT_SET.first, at: null, read: 0 };
  if (!db) return first;
  const had = kept.get(db);
  if (had && !fresh && now - had.read < LIMITS.cacheMs) return had;
  try {
    const [row] = await all<{ value: string; at: number }>(db, "SELECT value, at FROM settings WHERE key = 'ports'"), saved = row && (JSON.parse(row.value) as PortSet);
    // a condition added after they were saved starts with its first value
    const k: Kept = { set: saved ? { firefox: { ...PORT_SET.first.firefox, ...saved.firefox }, chrome: { ...PORT_SET.first.chrome, ...saved.chrome } } : PORT_SET.first, at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("ports:", e);
    return had ?? first;
  }
}

const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;
const lines = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? [...new Set((v as string[]).map((x) => x.trim().toLowerCase().replace(/\s+/g, " ")).filter(Boolean))] : null);
/** An extension by its address in Mozilla's store, or by the last part of it. */
const slug = (s: string) => { const m = /\/addon\/([^/?#]+)/.exec(s); try { return m ? decodeURIComponent(m[1]) : s; } catch { return s; } };

/** Conditions as they came from the page, or what is wrong with them. */
export function readPortSet(v: unknown): PortSet | string {
  const r = (v && typeof v === "object" ? v : {}) as { firefox?: Record<string, unknown>; chrome?: Record<string, unknown> }, f = r.firefox, c = r.chrome, { floor, most } = PORT_SET;
  const words = lines(c?.words), skip = lines(c?.skip)?.map(slug);
  if (!f || !c || !words || !skip || typeof c.blocking !== "boolean") return "These settings are not complete.";
  if (![[f.chromeUsers, 1], [f.otherUsers, 1], [c.users, floor.users], [c.sameUsers, floor.chrome], [c.alikeUsers, floor.chrome]].every(([n, from]) => whole(n, from as number, most.users))) return "One of the numbers of users is out of its range.";
  if (!whole(c.alike, floor.alike, 100)) return `Give a likeness from ${floor.alike} to 100.`;
  if (words.length > most.lines || skip.length > most.lines) return `Give ${most.lines} lines at most.`;
  if (words.some((w) => w.length < 3 || w.length > most.letters) || skip.some((s) => s.length > most.letters)) return `Give words of 3 to ${most.letters} letters.`;
  return { firefox: { chromeUsers: f.chromeUsers, otherUsers: f.otherUsers }, chrome: { users: c.users, sameUsers: c.sameUsers, alikeUsers: c.alikeUsers, alike: c.alike, blocking: c.blocking, words, skip: [...new Set(skip)] } } as PortSet;
}

const count = async (read: () => Promise<{ day: string | null; rows: unknown[] }>) => {
  try { const x = await read(); return x.day ? x.rows.length : null; } catch (e) { if (missingTable(e)) return null; throw e; }
};
/** How many terms are open on Firefox. null: the daily job has not compared anything yet. */
export const countGaps = async (db: Db | undefined, set: PortSet) => (db ? count(() => ports(db, set.firefox)) : null);
/** How long both lists are under these conditions. */
export async function countPorts(db: Db | undefined, set: PortSet): Promise<PortCounts> {
  const [firefox, chrome] = await Promise.all([countGaps(db, set), db ? count(() => readPortIns(db, set.chrome)) : null]);
  return { firefox, chrome };
}

type AdminPortsEnv = AuthEnv & { DB?: Db };
/** /api/admin/ports */
export async function adminPorts(env: AdminPortsEnv, now = Date.now()): Promise<AdminPorts> {
  const { set, at } = await portSetOf(env, now, true);
  return { set, at, first: PORT_SET.first, floor: PORT_SET.floor, most: PORT_SET.most.users, counts: await countPorts(env.DB, set), seconds: LIMITS.cacheMs / 1000 };
}

export async function savePortSet(env: AuthEnv, admin: string, set: PortSet, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('ports', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(JSON.stringify(set), now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'ports', 'conditions')").bind(now, admin),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { set, at: now, read: now });
}
