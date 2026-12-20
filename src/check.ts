/** Statistics for one term over the extensions found for it. */
import type { Item, Row, Stat } from "./types";

export const toks = (s: string | null | undefined) => (s ?? "").toLowerCase().match(/[a-z0-9.]+/g) ?? [];

export function stat(q: string, its: Item[], now = Date.now() / 1000): Stat {
  const qt = toks(q);
  const rows: Row[] = its.map((x) => {
    const n = toks(x.name).join(" ");
    const d = toks(`${x.name ?? ""} ${x.desc ?? ""}`).join(" ");
    return {
      id: x.id,
      name: x.name,
      users: x.users ?? 0,
      age: x.created ? Math.trunc((now - x.created) / 86400) : null,
      rel: qt.every((t) => d.includes(t)),
      reln: qt.every((t) => n.includes(t)),
      site: x.site,
    };
  });
  const R = rows.filter((r) => r.rel);
  const neu = R.filter((r) => r.age !== null && r.age <= 120);
  const ages = R.map((r) => r.age).filter((a): a is number => a !== null);
  return {
    q,
    n: rows.length,
    n_rel: R.length,
    max_rel: Math.max(0, ...R.map((r) => r.users)),
    big_rel: R.filter((r) => r.users >= 10000).length,
    max_all: Math.max(0, ...rows.map((r) => r.users)),
    n_new: neu.length,
    new_users: neu.reduce((s, r) => s + r.users, 0),
    new_max: Math.max(0, ...neu.map((r) => r.users)),
    min_age: ages.length ? Math.min(...ages) : null,
    rows,
  };
}

/** Relevant extensions launched in the last maxAge days, biggest first. */
export function entrants(s: Stat, maxAge = 120): Row[] {
  return s.rows.filter((r) => r.rel && r.age !== null && r.age <= maxAge).sort((a, b) => b.users - a.users);
}
