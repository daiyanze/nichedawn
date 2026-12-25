/**
 * Which extensions the scan reads again today, so that the whole store's names and user counts stay
 * current after the one-time backfill. No ledger is kept: an extension's turn comes from its id and its
 * age, so the same day always gives the same list and every id is read once per cycle of its tier.
 */
import { REFRESH } from "./config";
import type { RereadSet } from "./me";
import { tiersOf } from "./reread";


/** A stable number from an id, 0 <= slot < n. */
export function slot(id: string, n: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % n;
}

export const dayNumber = (day: string) => Math.floor(Date.parse(day + "T00:00:00Z") / 864e5);

/** The tier of an extension this many days old; an unknown age counts as old. */
const tierOf = (ageDays: number | undefined, s: RereadSet) => (ageDays !== undefined && ageDays >= 0 ? tiersOf(s).findIndex(([within]) => ageDays <= within) : 2);
/** How often (in days) it is read. */
export const everyDays = (ageDays: number | undefined, s: RereadSet = REFRESH.first): number => tiersOf(s)[tierOf(ageDays, s)][1];

/**
 * The ids due on `day`; none while re-reading is turned off. `age` gives the days since launch of the extensions whose launch date is
 * known; `skip` is what today's scan reads anyway. The youngest tier comes first, so the cap cuts the oldest, and not the same ones each time.
 */
export function due(ids: Iterable<string>, day: string, age: Map<string, number>, skip: Set<string>, s: RereadSet = REFRESH.first): string[] {
  if (!s.on) return [];
  const n = dayNumber(day), tiers = tiersOf(s), byTier = tiers.map(() => [] as string[]);
  for (const id of ids) {
    if (skip.has(id)) continue;
    const t = tierOf(age.get(id), s), every = tiers[t][1];
    if (every > 1 && slot(id, every) !== n % every) continue;
    byTier[t].push(id);
  }
  const out: string[] = [];
  for (const [k, t] of byTier.entries()) {
    const room = Math.max(0, s.max - out.length);
    // the last ones are cut by the clock too (REFRESH.maxMinutes)
    if (t.length > room || k === byTier.length - 1) {
      const at = new Map(t.map((id) => [id, slot(id + day, 1 << 30)]));
      t.sort((a, b) => at.get(a)! - at.get(b)!).splice(room);
    }
    for (const id of t) out.push(id);
  }
  return out;
}
