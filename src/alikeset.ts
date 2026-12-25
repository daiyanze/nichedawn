/** What counts as a lookalike (alike.ts), as an administrator sets it on /app/admin/alike, kept in the accounts database (settings, key "alike"). A change holds at the next look: nothing is read again. */
import { alikeOf } from "./alike";
import type { AccountsDb, AuthEnv } from "./auth";
import { ALIKE, LIMITS } from "./config";
import type { Read } from "./digest";
import type { Db } from "./items";
import type { AdminAlike, AlikeSet } from "./me";

interface Kept { set: AlikeSet; at: number | null; read: number }
/** Kept in memory for a few seconds, so that a page does not wait for the settings. */
const kept = new WeakMap<AccountsDb, Kept>();

/** The settings as they are now; when the database does not answer, the last ones read. A site without accounts has the first ones. */
export async function alikeSetOf(env: Partial<AuthEnv>, now = Date.now(), fresh = false): Promise<Kept> {
  const db = env.ACCOUNTS, first = { set: ALIKE.first, at: null, read: 0 };
  if (!db) return first;
  const had = kept.get(db);
  if (had && !fresh && now - had.read < LIMITS.cacheMs) return had;
  try {
    const [row] = (await db.prepare("SELECT value, at FROM settings WHERE key = 'alike'").bind().all<{ value: string; at: number }>()).results;
    const k: Kept = { set: row ? { ...ALIKE.first, ...(JSON.parse(row.value) as AlikeSet) } : ALIKE.first, at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("alike:", e);
    return had ?? first;
  }
}

/** Settings as they came from the page, or what is wrong with them. */
export function readAlikeSet(v: unknown): AlikeSet | string {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, { floor, top } = ALIKE;
  if (typeof r.on !== "boolean") return "These settings are not complete.";
  const n = {} as Omit<AlikeSet, "on">;
  for (const k of ["days", "words", "alike", "common", "alikeCommon"] as const) {
    const x = r[k];
    if (!Number.isInteger(x) || (x as number) < floor[k] || (x as number) > top[k]) return "One of the numbers is out of its range.";
    n[k] = x as number;
  }
  return { on: r.on, ...n };
}

/** How many extensions are on people's lists, and how many of them have a new one like them. Not whose, nor which. */
async function count(env: AuthEnv & { DB?: Db }, set: AlikeSet, read: Read): Promise<AdminAlike["count"]> {
  if (!env.DB) return null;
  const ids = (await env.ACCOUNTS!.prepare("SELECT DISTINCT item FROM mine").bind().all<{ item: string }>()).results.map((r) => r.item), { day, found } = await alikeOf(env.DB, ids, { ...set, on: true }, read);
  return day ? { own: ids.length, with: found.size, hits: [...found.values()].reduce((s, h) => s + h.length, 0) } : null;
}
export const tryAlike = async (env: AuthEnv & { DB?: Db }, set: AlikeSet, read: Read) => ({ count: await count(env, set, read) });

/** /api/admin/alike */
export async function adminAlike(env: AuthEnv & { DB?: Db }, read: Read, now = Date.now()): Promise<AdminAlike> {
  const { set, at } = await alikeSetOf(env, now, true);
  return { set, at, first: ALIKE.first, floor: ALIKE.floor, top: ALIKE.top, count: await count(env, set, read), seconds: LIMITS.cacheMs / 1000 };
}

export async function saveAlikeSet(env: AuthEnv, admin: string, set: AlikeSet, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('alike', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(JSON.stringify(set), now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'alike', 'conditions')").bind(now, admin),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { set, at: now, read: now });
}
