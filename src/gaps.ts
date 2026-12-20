/**
 * Openings: a term whose biggest extension left the store (delisted), has not been updated for
 * GAP.staleDays (stale), or is rated under GAP.lowRating (low_rating). Both come from data the scan already has: the snapshot diff and the
 * "updated" date on detail pages. An extension the scan never read cannot be reported as delisted.
 */
import { GAP } from "./config";
import { toks } from "./check";
import type { Evidence, Gap, Item, Stat } from "./types";

/** The biggest relevant extension of a term when it has GAP.minUsers+ users and no update for GAP.staleDays. */
export function staleLeader(s: Stat, items: Record<string, Item>, now: number): Gap | null {
  const top = s.rows.filter((r) => r.rel && r.id).sort((a, b) => b.users - a.users)[0];
  const updated = top && items[top.id!]?.updated;
  if (!top || !updated || top.users < GAP.minUsers) return null;
  const days = Math.trunc((now - updated) / 86400);
  return days >= GAP.staleDays ? { kind: "stale", term: s.q, id: top.id!, name: top.name, users: top.users, days } : null;
}

/** The biggest relevant extension of a term when it has GAP.minUsers+ users and a rating under GAP.lowRating. */
export function lowRatedLeader(s: Stat, items: Record<string, Item>): Gap | null {
  const top = s.rows.filter((r) => r.rel && r.id).sort((a, b) => b.users - a.users)[0];
  const x = top && items[top.id!];
  if (!top || !x || top.users < GAP.minUsers || x.rating == null || (x.nr ?? 0) < GAP.minRatings || x.rating >= GAP.lowRating) return null;
  return { kind: "low_rating", term: s.q, id: top.id!, name: top.name, users: top.users, days: null, rating: Math.round(x.rating * 10) / 10, ratings: x.nr! };
}

export function findGaps(ev: Evidence, stats: Stat[]): Gap[] {
  const out: Gap[] = [];
  for (const s of stats) {
    for (const g of [staleLeader(s, ev.items, ev.now), lowRatedLeader(s, ev.items)]) if (g) out.push(g);
  }
  for (const x of ev.gone ?? []) {
    const name = toks(x.name).join(" ");
    const terms = ev.terms.filter((q) => { const qt = toks(q); return qt.length > 0 && qt.every((t) => name.includes(t)); });
    for (const term of terms.length ? terms : [""]) out.push({ kind: "delisted", term, id: x.id, name: x.name, users: x.users ?? 0, days: null });
  }
  return out.sort((a, b) => b.users - a.users);
}
