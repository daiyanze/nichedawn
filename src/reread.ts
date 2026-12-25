/**
 * How often the scan reads an extension again, as an administrator sets it (rereadset.ts, /app/admin/reread), and what the site says about it.
 * Every text that names a day count comes from here, so that none can differ from what the scan does. Pure: shared by the scan, the Worker, the build and the pages.
 */
import { REFRESH } from "./config";
import type { RereadSet } from "./me";

/** The youngest first: launched within so many days, read every so many. The rest has no end. */
export const tiersOf = (s: RereadSet): [within: number, every: number][] => [[s.young, s.youngEvery], [s.mid, s.midEvery], [Infinity, s.every]];

/** How many extensions the store has, and `by[d]`: how many launched at most d days ago, up to the oldest age a tier can end at. The build counts them (data/index/ages.json). */
export interface Ages { total: number; by: number[] }
export function agesOf(created: Iterable<number | null | undefined>, now: number): Ages {
  const by = Array<number>(REFRESH.top.mid + 1).fill(0);
  let total = 0;
  for (const c of created) {
    total++;
    const d = c ? Math.max(0, Math.floor((now - c) / 86400)) : Infinity;
    if (d < by.length) by[d]++;
  }
  for (let d = 1; d < by.length; d++) by[d] += by[d - 1];
  return { total, by };
}
/** Pages a day each tier takes. */
export function loadOf(s: RereadSet, a: Ages): [number, number, number] {
  const young = a.by[s.young] ?? 0, mid = a.by[s.mid] ?? 0;
  return [Math.round(young / s.youngEvery), Math.round((mid - young) / s.midEvery), Math.round((a.total - mid) / s.every)];
}

/** What was kept, or the first settings when there is nothing or it makes no sense any more: the scan must always have a rule. */
export function setFrom(value: string | null | undefined): RereadSet {
  try {
    const s = value ? readRereadSet(JSON.parse(value)) : "";
    if (typeof s !== "string") return s;
  } catch { /* not JSON */ }
  return REFRESH.first;
}

const NUMBERS = ["young", "youngEvery", "mid", "midEvery", "every", "max"] as const;
/** Settings as they came from the page, or what is wrong with them. */
export function readRereadSet(v: unknown): RereadSet | string {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, { floor, top } = REFRESH;
  if (typeof r.on !== "boolean") return "These settings are not complete.";
  const n = {} as Omit<RereadSet, "on">;
  for (const k of NUMBERS) {
    const x = r[k];
    if (!Number.isInteger(x) || (x as number) < floor[k] || (x as number) > top[k]) return "One of the numbers is out of its range.";
    n[k] = x as number;
  }
  if (n.young >= n.mid) return "The second age has to be above the first.";
  if (n.youngEvery > n.midEvery || n.midEvery > n.every) return "Older extensions cannot be read more often than newer ones.";
  return { on: r.on, ...n };
}

/** What does not fit in a day would never be read: such settings are not saved. */
export const tooMuch = (s: RereadSet, a: Ages | null) => (s.on && a && loadOf(s, a).reduce((x, y) => x + y, 0) > s.max ? "That is more pages a day than the most allowed." : null);

type Tongue = "en" | "zh";
const n = (v: number) => v.toLocaleString("en-US");
const how = (every: number, lang: Tongue) => (lang === "zh" ? (every === 1 ? "每天" : `约每 ${every} 天`) : every === 1 ? "every day" : `about every ${every} days`);

/** The whole rule in a sentence. */
export function planSays(s: RereadSet, lang: Tongue = "en"): string {
  if (!s.on) return lang === "zh" ? "目前不重读插件，数字停在最后一次读取的那天。" : "Extensions are not read again at the moment, so a number stays as it was on the day it was read.";
  return lang === "zh"
    ? `上线 ${s.young} 天内的插件${how(s.youngEvery, lang)}读一次，${s.mid} 天内的${how(s.midEvery, lang)}读一次，更早的${how(s.every, lang)}读一次。`
    : `Extensions launched in the last ${s.young} days are read ${how(s.youngEvery, lang)}, those of the last ${s.mid} days ${how(s.midEvery, lang)}, and older ones ${how(s.every, lang)}.`;
}
/** How late something that changed on a store page can show up here. */
export function lateSays(s: RereadSet, lang: Tongue = "en"): string {
  if (!s.on) return lang === "zh" ? "目前不重读插件，所以不会出现新的变化。" : "Extensions are not read again at the moment, so no new changes show up.";
  return lang === "zh" ? `变化最多可能晚 ${s.every} 天才出现。` : `A change can show up to ${s.every} days late.`;
}
/** One extension of this age. */
export function oftenSays(s: RereadSet, every: number): string {
  return s.on ? `The scan reads this extension ${how(every, "en")} and keeps a count when it changed.` : "The scan does not read this extension again at the moment.";
}

/** What the manual writes where one of these sentences goes: the Worker fills it in with what is set at that moment. */
const STANDIN = /REREAD-(PLAN|LATE|MOST)-(EN|ZH)/g;
export const withReread = (text: string, s: RereadSet): string => text.replace(STANDIN, (_, what: string, l: string) => {
  const lang = l === "ZH" ? "zh" : "en";
  return what === "PLAN" ? planSays(s, lang) : what === "LATE" ? lateSays(s, lang) : n(s.max);
});
