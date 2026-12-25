/** What the page Sites goes by, as an administrator sets it on /app/admin/sites, kept in the accounts database (settings, key "sites"). A change holds at the next look, but for `wide`, which the daily count uses (scripts/sites.ts). */
import type { AccountsDb, AuthEnv } from "./auth";
import { LIMITS, SITES } from "./config";
import { missingTable, type Db } from "./items";
import type { AdminSites, SiteSet } from "./me";
import { coverageOf, fewSites, readBoard } from "./sites";
import { hostIn } from "./sitehost";

interface Kept { set: SiteSet; at: number | null; read: number }
/** Kept in memory for a few seconds, so that a page does not wait for the settings. */
const kept = new WeakMap<AccountsDb, Kept>();

/** The settings as they are now; when the database does not answer, the last ones read. A site without accounts has the first ones. */
export async function siteSetOf(env: Partial<AuthEnv>, now = Date.now(), fresh = false): Promise<Kept> {
  const db = env.ACCOUNTS, first = { set: SITES.first, at: null, read: 0 };
  if (!db) return first;
  const had = kept.get(db);
  if (had && !fresh && now - had.read < LIMITS.cacheMs) return had;
  try {
    const [row] = (await db.prepare("SELECT value, at FROM settings WHERE key = 'sites'").bind().all<{ value: string; at: number }>()).results;
    const k: Kept = { set: row ? { ...SITES.first, ...(JSON.parse(row.value) as SiteSet) } : SITES.first, at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("sites:", e);
    return had ?? first;
  }
}

/** Settings as they came from the page, or what is wrong with them. */
export function readSiteSet(v: unknown): SiteSet | string {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, { floor, top } = SITES;
  if (!Array.isArray(r.skip) || !r.skip.every((x) => typeof x === "string")) return "These settings are not complete.";
  const n = {} as Omit<SiteSet, "skip">;
  for (const k of ["users", "most", "ready", "stale", "grow", "wide"] as const) {
    const x = r[k];
    if (!Number.isInteger(x) || (x as number) < floor[k] || (x as number) > top[k]) return "One of the numbers is out of its range.";
    n[k] = x as number;
  }
  const lines = (r.skip as string[]).map((x) => x.trim()).filter(Boolean), skip = [...new Set(lines.map(hostIn))];
  if (lines.length > top.lines) return `Give ${top.lines} lines at most.`;
  if (skip.some((x) => !x || x.length > top.letters)) return "Give websites like example.com, one a line.";
  return { ...n, skip: skip as string[] };
}

/** How long the list would be, and how much of the store is read. */
export async function trySites(db: Db | undefined, set: SiteSet): Promise<Pick<AdminSites, "count" | "read" | "store">> {
  const none = { count: null, read: 0, store: 0 };
  if (!db) return none;
  try {
    const { read, store, day } = await coverageOf(db, set);
    return day ? { count: fewSites(await readBoard(db), set).length, read, store } : none;
  } catch (e) {
    if (missingTable(e)) return none;
    throw e;
  }
}

type AdminSitesEnv = AuthEnv & { DB?: Db };
/** /api/admin/sites */
export async function adminSites(env: AdminSitesEnv, now = Date.now()): Promise<AdminSites> {
  const { set, at } = await siteSetOf(env, now, true);
  return { set, at, first: SITES.first, floor: SITES.floor, top: SITES.top, ...(await trySites(env.DB, set)), seconds: LIMITS.cacheMs / 1000 };
}

export async function saveSiteSet(env: AuthEnv, admin: string, set: SiteSet, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('sites', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(JSON.stringify(set), now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'sites', 'conditions')").bind(now, admin),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { set, at: now, read: now });
}
