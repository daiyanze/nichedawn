/** What the name check goes by, as an administrator sets it on /app/admin/names, kept in the accounts database (settings, key "names"). A change holds at the next check: nothing is read again. */
import type { AccountsDb, AuthEnv } from "./auth";
import { LIMITS, NAMING } from "./config";
import type { AdminNames, NameSet } from "./me";

interface Kept { set: NameSet; at: number | null; read: number }
/** Kept in memory for a few seconds, so that a check does not wait for the settings. */
const kept = new WeakMap<AccountsDb, Kept>();

/** The settings as they are now; when the database does not answer, the last ones read. A site without accounts has the first ones. */
export async function nameSetOf(env: Partial<AuthEnv>, now = Date.now(), fresh = false): Promise<Kept> {
  const db = env.ACCOUNTS, first = { set: NAMING.first, at: null, read: 0 };
  if (!db) return first;
  const had = kept.get(db);
  if (had && !fresh && now - had.read < LIMITS.cacheMs) return had;
  try {
    const [row] = (await db.prepare("SELECT value, at FROM settings WHERE key = 'names'").bind().all<{ value: string; at: number }>()).results;
    const k: Kept = { set: row ? { ...NAMING.first, ...(JSON.parse(row.value) as NameSet) } : NAMING.first, at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("names:", e);
    return had ?? first;
  }
}

const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;

/** Settings as they came from the page, or what is wrong with them. */
export function readNameSet(v: unknown): NameSet | string {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, { floor, top } = NAMING;
  if (!Array.isArray(r.brands) || !r.brands.every((x) => typeof x === "string")) return "These settings are not complete.";
  if (!whole(r.words, floor.words, top.words)) return `Give a number of words from ${floor.words} to ${top.words}.`;
  if (!whole(r.users, floor.users, top.users)) return "One of the numbers of users is out of its range.";
  // one brand in two spellings of its capitals is one brand
  const brands = [...new Map((r.brands as string[]).map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean).map((x) => [x.toLowerCase(), x])).values()];
  if (brands.length > top.lines) return `Give ${top.lines} lines at most.`;
  if (brands.some((x) => [...x].length < 2 || [...x].length > top.letters)) return `Give brands of 2 to ${top.letters} letters.`;
  return { words: r.words, users: r.users, brands };
}

/** /api/admin/names */
export async function adminNames(env: AuthEnv, now = Date.now()): Promise<AdminNames> {
  const { set, at } = await nameSetOf(env, now, true);
  return { set, at, first: NAMING.first, floor: NAMING.floor, top: { words: NAMING.top.words, users: NAMING.top.users }, seconds: LIMITS.cacheMs / 1000 };
}

export async function saveNameSet(env: AuthEnv, admin: string, set: NameSet, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('names', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(JSON.stringify(set), now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'names', 'conditions')").bind(now, admin),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { set, at: now, read: now });
}
