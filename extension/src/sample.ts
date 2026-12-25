/**
 * The panel on the site's landing page: made-up keywords in place of the scan (src/sample.ts wrote them, the
 * site's build put them in /panel/sample.json), so a visitor sees every part of a reading whatever the day's
 * scan found. Never used by the installed extension.
 */
import type { CheckResult } from "../../src/live";
import type { NewTerm } from "../../src/termlist";
import type { TrendDay } from "../../web/components/termchart";
import type { Lookup } from "./data";
import { fromCheck, type Reading } from "./model";

export interface SampleFile { day: string; checks: CheckResult[]; trend: Record<string, TrendDay[]> }

export class SampleData {
  private file: Promise<SampleFile>;
  constructor(url: string) {
    this.file = fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<SampleFile>; });
  }
  private async reading(term: string): Promise<Reading | null> {
    const c = (await this.file).checks.find((x) => x.term === term);
    return c ? { ...fromCheck(c), source: "scan" } : null;
  }
  /** the site's copy never stands beside a store page */
  async item(): Promise<null> { return null; }
  async lookup(term: string): Promise<Lookup> {
    const reading = await this.reading(term);
    return reading ? { kind: "reading", reading } : { kind: "none", term };
  }
  /** A keyword that is not among the samples has nothing to check against. */
  async live(term: string): Promise<Reading> {
    const reading = await this.reading(term);
    if (!reading) throw new Error("not a sample keyword");
    return reading;
  }
  async trend(term: string): Promise<TrendDay[]> {
    return (await this.file).trend[term] ?? [];
  }
  async today(): Promise<{ day: string | null; n: number; terms: NewTerm[] }> {
    const f = await this.file;
    const terms = f.checks.map((c) => { const r = fromCheck(c); return { term: r.term, status: r.status, early: r.early, age: r.age, entrants: r.entrants, daysLeft: r.daysLeft }; });
    return { day: f.day, n: terms.length, terms: terms.sort((a, b) => b.early - a.early) };
  }
}
