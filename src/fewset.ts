/** When an extension has few ratings for its users (few.ts), as an administrator sets it on /app/admin/few, kept in the accounts database (settings, key "few"). A change holds at the next look: nothing is counted again. */
import type { AccountsDb, AuthEnv } from "./auth";
import { FEW, LIMITS } from "./config";
import type { Read } from "./digest";
import { countFew, type FewFile } from "./few";
import type { AdminFew, FewSet } from "./me";

interface Kept { set: FewSet; at: number | null; read: number }
/** Kept in memory for a few seconds, so that a page does not wait for the settings. */
const kept = new WeakMap<AccountsDb, Kept>();

/** The settings as they are now; when the database does not answer, the last ones read. A site without accounts has the first ones. */
export async function fewSetOf(env: Partial<AuthEnv>, now = Date.now(), fresh = false): Promise<Kept> {
  const db = env.ACCOUNTS, first = { set: FEW.first, at: null, read: 0 };
  if (!db) return first;
  const had = kept.get(db);
  if (had && !fresh && now - had.read < LIMITS.cacheMs) return had;
  try {
    const [row] = (await db.prepare("SELECT value, at FROM settings WHERE key = 'few'").bind().all<{ value: string; at: number }>()).results;
    const k: Kept = { set: row ? { ...FEW.first, ...(JSON.parse(row.value) as FewSet) } : FEW.first, at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("few:", e);
    return had ?? first;
  }
}

/** Settings as they came from the page, or what is wrong with them. */
export function readFewSet(v: unknown): FewSet | string {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, { floor, top } = FEW;
  if (typeof r.on !== "boolean") return "These settings are not complete.";
  const n = {} as Omit<FewSet, "on">;
  for (const k of ["users", "share", "others"] as const) {
    const x = r[k];
    if (!Number.isInteger(x) || (x as number) < floor[k] || (x as number) > top[k]) return "One of the numbers is out of its range.";
    n[k] = x as number;
  }
  return { on: r.on, ...n };
}

/** How many extensions of the store there would be. null: the build has not counted yet. */
export async function tryFew(set: FewSet, read: Read): Promise<Pick<AdminFew, "count">> {
  const file = await read<FewFile | null>("/data/index/few.json", null);
  return { count: file && countFew(file, set) };
}

/** /api/admin/few */
export async function adminFew(env: AuthEnv, read: Read, now = Date.now()): Promise<AdminFew> {
  const { set, at } = await fewSetOf(env, now, true);
  return { set, at, first: FEW.first, floor: FEW.floor, top: FEW.top, ...(await tryFew(set, read)), seconds: LIMITS.cacheMs / 1000 };
}

export async function saveFewSet(env: AuthEnv, admin: string, set: FewSet, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('few', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(JSON.stringify(set), now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'few', 'conditions')").bind(now, admin),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { set, at: now, read: now });
}
