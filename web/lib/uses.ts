/** What somebody has left of each feature today, in the order it is shown. No DOM. */
import { pageFeatures } from "../../src/features";
import type { Feature, Limit, OverCredits, UsesToday } from "../../src/me";

export interface Left { id: Feature; limit: number; left: number; /** what it is after the free trial */ after?: Limit }

/** Limited features, the one with the smallest share left first (untouched ones keep the usual order), then those without a limit. A closed one is left out. */
export function byLeft(features: UsesToday["features"]) {
  const limited: Left[] = [], free: Feature[] = [];
  for (const { id, used, paid = 0, limit, after } of features) {
    if (limit === null) free.push(id);
    else if (limit > 0) limited.push({ id, limit, left: Math.max(0, limit - used + paid), ...(after !== undefined && { after }) });
  }
  return { limited: limited.sort((a, b) => a.left / a.limit - b.left / b.limit), free };
}

/** The limited features of one page, in the page's own order; none while nobody is stopped, or for an administrator. */
export function leftAt(path: string, u: UsesToday): Left[] {
  if (!u.inForce || u.admin) return [];
  const { limited } = byLeft(u.features);
  // after the trial what is closed still goes for credits, and says what it takes
  const paid = (f: Feature): Left[] => { const c = u.past && u.features.some((x) => x.id === f && x.limit === 0) ? creditsAt(u, f) : null; return c && c.left >= c.cost ? [{ id: f, limit: 0, left: 0 }] : []; };
  return pageFeatures(path).flatMap((f) => limited.find((l) => l.id === f) ?? paid(f));
}

/** How much of the day is left over all limited features, 0 to 1, each counting the same; 1 for an administrator, whom nothing stops. */
export function shareLeft(u: UsesToday): number {
  const { limited } = byLeft(u.features);
  if (u.past && !limited.length) return 0;
  return u.admin || !limited.length ? 1 : limited.reduce((sum, l) => sum + l.left / l.limit, 0) / limited.length;
}

/** What credits do once a feature is used up; null when there are none to have or it takes none. */
export const creditsAt = ({ features, credits: { left, sold, costs } }: UsesToday, f: Feature): OverCredits | null => ((left || sold) && costs[f] && !atMost(features, f) ? { cost: costs[f], left, sold } : null);
/** The most of a day is reached, which credits do not go past. */
const atMost = (features: UsesToday["features"], f: Feature) => { const x = features.find((y) => y.id === f); return !!x && x.most !== null && x.used >= x.most; };
/** "1 credit", "3 credits". */
export const inCredits = (n: number) => `${n.toLocaleString("en-US")} credit${n === 1 ? "" : "s"}`;

/** Few enough to say so. */
export const isLow = ({ left, limit }: Left) => left > 0 && left <= limit / 5;

/** The page a feature is used on, from the app's root. Term and extension pages are opened from the others. */
export const PAGE: Partial<Record<Feature, string>> = {
  today: "/", check: "/check", terms: "/terms", search: "/items", compare: "/compare", lists: "/items", publisher: "/devs", sites: "/sites", ports: "/ports", signals: "/signals",
  reports: "/week", record: "/record", replay: "/replay", following: "/following", mine: "/mine", listing: "/mine/check", names: "/name", feed: "/export", download: "/export", mcp: "/agent",
};
