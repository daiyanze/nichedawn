/**
 * Which extensions the scan reads again today, so that the whole store's names and user counts stay
 * current after the one-time backfill. No ledger is kept: an extension's turn comes from its id and its
 * age, so the same day always gives the same list and every id is read once per cycle of its tier.
 */
import { REFRESH } from "./config";

export type RefreshRule = Pick<typeof REFRESH, "tiers" | "cycleDays" | "max">;

/** A stable number from an id, 0 <= slot < n. */
export function slot(id: string, n: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % n;
}

export const dayNumber = (day: string) => Math.floor(Date.parse(day + "T00:00:00Z") / 864e5);

/** How often (in days) an extension this many days old is read; unknown age counts as old. */
export function everyDays(ageDays: number | undefined, r: Pick<RefreshRule, "tiers" | "cycleDays"> = REFRESH): number {
  if (ageDays !== undefined && ageDays >= 0) for (const [within, every] of r.tiers) if (ageDays <= within) return every;
  return r.cycleDays;
}

/**
 * The ids due on `day`. `age` gives the days since launch of the extensions whose launch date is known;
 * `skip` is what today's scan reads anyway. The youngest tier comes first, so the cap cuts the oldest.
 */
export function due(ids: Iterable<string>, day: string, age: Map<string, number>, skip: Set<string>, r: RefreshRule = REFRESH): string[] {
  const n = dayNumber(day);
  const byTier = Array.from({ length: r.tiers.length + 1 }, () => [] as string[]);
  for (const id of ids) {
    if (skip.has(id)) continue;
    const every = everyDays(age.get(id), r);
    if (every > 1 && slot(id, every) !== n % every) continue;
    const t = r.tiers.findIndex(([, e]) => e === every);
    byTier[t < 0 ? r.tiers.length : t].push(id);
  }
  return byTier.flat().slice(0, r.max);
}
