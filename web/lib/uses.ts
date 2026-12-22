/** What somebody has left of each feature today, in the order it is shown. No DOM. */
import type { Feature, UsesToday } from "../../src/me";

/** Limited features, the one with the smallest share left first (untouched ones keep the usual order), then those without a limit. A closed one is left out. */
export function byLeft(features: UsesToday["features"]) {
  const limited: { id: Feature; limit: number; left: number }[] = [], free: Feature[] = [];
  for (const { id, used, limit } of features) {
    if (limit === null) free.push(id);
    else if (limit > 0) limited.push({ id, limit, left: Math.max(0, limit - used) });
  }
  return { limited: limited.sort((a, b) => a.left / a.limit - b.left / b.limit), free };
}
