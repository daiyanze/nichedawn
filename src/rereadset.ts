/**
 * How often extensions are read again, as an administrator sets it on /app/admin/reread, kept in the accounts database (settings, key "reread").
 * The daily scan takes it from there before it starts (scripts/followed.ts); the texts of the site follow it at once.
 */
import type { AccountsDb, AuthEnv } from "./auth";
import { LIMITS, REFRESH } from "./config";
import type { Read } from "./digest";
import { missingTable, type Db } from "./items";
import type { AdminReread, RereadSet } from "./me";
import { setFrom, type Ages } from "./reread";
import type { RunFacts, StepRow } from "./runs";

interface Kept { set: RereadSet; at: number | null; read: number }
/** Kept in memory for a few seconds, so that a page does not wait for the settings. */
const kept = new WeakMap<AccountsDb, Kept>();
export const REREAD_SQL = "SELECT value, at FROM settings WHERE key = 'reread'";

/** The settings as they are now; when the database does not answer, the last ones read. A site without accounts has the first ones. */
export async function rereadSetOf(env: Partial<AuthEnv>, now = Date.now(), fresh = false): Promise<Kept> {
  const db = env.ACCOUNTS, first = { set: REFRESH.first, at: null, read: 0 };
  if (!db) return first;
  const had = kept.get(db);
  if (had && !fresh && now - had.read < LIMITS.cacheMs) return had;
  try {
    const [row] = (await db.prepare(REREAD_SQL).bind().all<{ value: string; at: number }>()).results;
    const k: Kept = { set: setFrom(row?.value), at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("reread:", e);
    return had ?? first;
  }
}

/** The last scan that read extensions again: how many, and how long that took. */
async function lastReread(db: Db | undefined): Promise<AdminReread["last"]> {
  if (!db) return null;
  try {
    const { results } = await db.prepare("SELECT facts, steps FROM runs WHERE job = 'scan' AND ok = 1 ORDER BY started DESC LIMIT 5").bind().all<{ facts: string | null; steps: string | null }>();
    for (const r of results) {
      const pages = (JSON.parse(r.facts ?? "{}") as RunFacts).reread, step = (JSON.parse(r.steps ?? "[]") as StepRow[]).find((s) => s[0] === "refresh");
      if (pages && step) return { pages, minutes: (step[2] - step[1]) / 60_000 };
    }
  } catch (e) { if (!missingTable(e)) console.error("reread:", e); }
  return null;
}

export const agesFile = (read: Read) => read<Ages | null>("/data/index/ages.json", null);
/** /api/admin/reread */
export async function adminReread(env: AuthEnv & { DB?: Db }, read: Read, now = Date.now()): Promise<AdminReread> {
  const [{ set, at }, ages, last] = await Promise.all([rereadSetOf(env, now, true), agesFile(read), lastReread(env.DB)]);
  return { set, at, first: REFRESH.first, floor: REFRESH.floor, top: REFRESH.top, ages, last, minutes: REFRESH.maxMinutes, seconds: LIMITS.cacheMs / 1000 };
}

export async function saveRereadSet(env: AuthEnv, admin: string, set: RereadSet, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('reread', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(JSON.stringify(set), now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'reread', 'conditions')").bind(now, admin),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { set, at: now, read: now });
}
