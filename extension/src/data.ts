/** What the panel asks for, from the site's files and the day cache (cache.ts). */
import * as api from "./api";
import { DayCache } from "./cache";
import { trendDays, type TrendDay } from "../../web/components/termchart";
import { fromCheck, fromScan, lastDay, latestDay, newTerms, todayList, type NewTerm, type Reading } from "./model";

export type Lookup = { kind: "reading"; reading: Reading } | { kind: "none"; term: string };

export class Data {
  constructor(private cache: DayCache) {}

  /** The scan's reading of a term, a live reading made earlier today, or "none" when no scan has checked it. */
  async lookup(term: string): Promise<Lookup> {
    const hit = await this.cache.get<Reading>(`t:${term}`);
    if (hit) return { kind: "reading", reading: hit };
    const idx = await api.termIndex();
    const day = lastDay(idx, term);
    if (!day) return { kind: "none", term };
    const [rows, kept] = await Promise.all([api.judged(day), api.kept(term).catch(() => null)]);
    const row = rows.get(term);
    if (!row) return { kind: "none", term };
    const reading = fromScan(term, day, row, (kept?.day === day && kept.brief) || undefined, idx);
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
    const [idx, kept, days] = await Promise.all([api.termIndex(), api.kept(term), api.days()]);
    return trendDays(term, idx, { [term]: kept.history }, Object.keys(days).sort(), "u");
  }

  /** The terms the newest scan checked for the first time. */
  async today(): Promise<{ day: string | null; terms: NewTerm[] }> {
    const hit = await this.cache.get<{ day: string | null; terms: NewTerm[] }>("today");
    if (hit) return hit;
    const day = latestDay(await api.days());
    if (!day) return { day: null, terms: [] };
    const idx = await api.termIndex();
    const fresh = newTerms(idx, day);
    const [rows, left] = fresh.length ? await Promise.all([api.judged(day), api.left(day).catch(() => ({}))]) : [new Map(), {}];
    const out = { day, terms: todayList(fresh, rows, left) };
    await this.cache.set("today", out);
    return out;
  }
}
