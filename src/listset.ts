/** What the listing check goes by, as an administrator sets it on /app/admin/listing, kept in the accounts database (settings, key "listing"). A change holds at the next check: nothing is read again. */
import type { AccountsDb, AuthEnv } from "./auth";
import { LIMITS, LISTING } from "./config";
import { RULE_IDS } from "./draft";
import type { AdminListing, ListSet } from "./me";

interface Kept { set: ListSet; at: number | null; read: number }
/** Kept in memory for a few seconds, so that a check does not wait for the settings. */
const kept = new WeakMap<AccountsDb, Kept>();

/** The settings as they are now; when the database does not answer, the last ones read. A site without accounts has the first ones. */
export async function listSetOf(env: Partial<AuthEnv>, now = Date.now(), fresh = false): Promise<Kept> {
  const db = env.ACCOUNTS, first = { set: LISTING.first, at: null, read: 0 };
  if (!db) return first;
  const had = kept.get(db);
  if (had && !fresh && now - had.read < LIMITS.cacheMs) return had;
  try {
    const [row] = (await db.prepare("SELECT value, at FROM settings WHERE key = 'listing'").bind().all<{ value: string; at: number }>()).results;
    const k: Kept = { set: row ? { ...LISTING.first, ...(JSON.parse(row.value) as ListSet) } : LISTING.first, at: row?.at ?? null, read: now };
    kept.set(db, k);
    return k;
  } catch (e) {
    console.error("listing:", e);
    return had ?? first;
  }
}

const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;

/** Settings as they came from the page, or what is wrong with them. */
export function readListSet(v: unknown): ListSet | string {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, { floor, top } = LISTING, out: Partial<ListSet> = {};
  for (const k of ["others", "enough", "every", "few", "repeats"] as const) {
    if (!whole(r[k], floor[k], top[k])) return "One of the numbers is out of its range.";
    out[k] = r[k] as number;
  }
  if (out.enough! > out.others!) return "More have to be known than are compared.";
  for (const k of ["slow", "slowHosts"] as const) {
    const a = r[k];
    if (!Array.isArray(a) || !a.every((x) => typeof x === "string")) return "These settings are not complete.";
    const names = [...new Set((a as string[]).map((x) => x.trim()).filter(Boolean))];
    if (names.length > top.lines) return `Give ${top.lines} lines at most.`;
    if (!names.every((x) => /^[A-Za-z][\w.]{0,60}$/.test(x))) return "Write each permission as the manifest does, one a line.";
    out[k] = names;
  }
  if (!Array.isArray(r.off) || !r.off.every((x) => typeof x === "string")) return "These settings are not complete.";
  // a rule that is gone since is no reason to refuse the rest
  out.off = RULE_IDS.filter((id) => (r.off as string[]).includes(id));
  return out as ListSet;
}

/** /api/admin/listing */
export async function adminListing(env: AuthEnv, now = Date.now()): Promise<AdminListing> {
  const { set, at } = await listSetOf(env, now, true);
  return { set, at, first: LISTING.first, floor: LISTING.floor, top: LISTING.top, seconds: LIMITS.cacheMs / 1000 };
}

export async function saveListSet(env: AuthEnv, admin: string, set: ListSet, now = Date.now()) {
  const db = env.ACCOUNTS!;
  await db.batch([
    db.prepare("INSERT INTO settings (key, value, at) VALUES ('listing', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at").bind(JSON.stringify(set), now),
    db.prepare("INSERT INTO admin_log (at, admin, what, target) VALUES (?, ?, 'listing', 'conditions')").bind(now, admin),
  ] as unknown as D1PreparedStatement[]);
  kept.set(db, { set, at: now, read: now });
}
