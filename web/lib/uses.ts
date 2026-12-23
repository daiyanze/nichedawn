/** What somebody has left of each feature today, in the order it is shown. No DOM. */
import { pageFeatures } from "../../src/features";
import type { Feature, UsesToday } from "../../src/me";

export interface Left { id: Feature; limit: number; left: number }

/** Limited features, the one with the smallest share left first (untouched ones keep the usual order), then those without a limit. A closed one is left out. */
export function byLeft(features: UsesToday["features"]) {
  const limited: Left[] = [], free: Feature[] = [];
  for (const { id, used, limit } of features) {
    if (limit === null) free.push(id);
    else if (limit > 0) limited.push({ id, limit, left: Math.max(0, limit - used) });
  }
  return { limited: limited.sort((a, b) => a.left / a.limit - b.left / b.limit), free };
}

/** The limited features of one page, in the page's own order; none while nobody is stopped, or for an administrator. */
export function leftAt(path: string, u: UsesToday): Left[] {
  if (!u.inForce || u.admin) return [];
  const { limited } = byLeft(u.features);
  return pageFeatures(path).flatMap((f) => limited.find((l) => l.id === f) ?? []);
}

/** Few enough to say so. */
export const isLow = ({ left, limit }: Left) => left > 0 && left <= limit / 5;

/** The page a feature is used on, from the app's root. Term and extension pages are opened from the others. */
export const PAGE: Partial<Record<Feature, string>> = {
  today: "/", check: "/check", terms: "/terms", search: "/items", lists: "/items", publisher: "/devs", ports: "/ports", signals: "/signals",
  reports: "/week", record: "/record", replay: "/replay", following: "/following", feed: "/export", download: "/export", mcp: "/agent",
};
