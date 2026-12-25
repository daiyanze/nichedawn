/** What the panel asks for, from the site's files and the day cache (cache.ts). */
import * as api from "./api";
import { DayCache } from "./cache";
import { trendDays, type TrendDay } from "../../web/components/termchart";
import type { ItemPage } from "../../src/items";
import type { NewTerm } from "../../src/termlist";
import { fromCheck, fromScan, lastDay, latestDay, type Reading } from "./model";

export type Lookup = { kind: "reading"; reading: Reading } | { kind: "none"; term: string };

export class Data {
  constructor(private cache: DayCache) {}

  /** The scan's reading of a term, a live reading made earlier today, or "none" when no scan has checked it. */
  async lookup(term: string): Promise<Lookup> {
    const hit = await this.cache.get<Reading>(`t:${term}`);
    if (hit) return { kind: "reading", reading: hit };
    const kept = await api.kept(term), day = lastDay(kept.days);
    if (!day || !kept.row) return { kind: "none", term };
    const reading = fromScan(term, day, kept.row, (kept.day === day && kept.brief) || undefined, kept.days);
    await this.cache.set(`t:${term}`, reading);
    return { kind: "reading", reading };
  }

  /** The instant check (/api/check), kept for the rest of the day like a scan reading. */
  async live(term: string): Promise<Reading> {
    const reading = fromCheck(await api.check(term));
    await this.cache.set(`t:${term}`, reading);
    return reading;
  }

  /** The term day by day, as the site's term page draws it: users of the new entrants, and the status of each scan day. */
  async trend(term: string): Promise<TrendDay[]> {
    const [kept, days] = await Promise.all([api.kept(term), api.days()]);
    return trendDays(term, { [term]: kept.days }, { [term]: kept.history }, Object.keys(days).sort(), "u");
  }

  /** What the scans know about one extension, or null when they have not read it. A null is not kept: the next scan may have it. */
  async item(id: string): Promise<ItemPage | null> {
    const hit = await this.cache.get<ItemPage>(`i:${id}`);
    if (hit) return hit;
    const p = await api.item(id);
    if (p) await this.cache.set(`i:${id}`, p);
    return p;
  }

  /** The terms the newest scan checked for the first time. */
  async today(): Promise<{ day: string | null; n: number; terms: NewTerm[] }> {
    // "new": what an older version of the panel kept under "today" has no n
    const hit = await this.cache.get<{ day: string | null; n: number; terms: NewTerm[] }>("new");
    if (hit) return hit;
    if (!latestDay(await api.days())) return { day: null, n: 0, terms: [] };
    const out = await api.fresh();
    await this.cache.set("new", out);
    return out;
  }
}
