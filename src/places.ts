/**
 * The rules of sponsorships that the Worker and the pages share: the places, the days, the price, and what the words may be.
 * Nothing here asks the database or the page.
 */
import { SPONSOR } from "./config";
import type { ProPlan, SponsorPlace, SponsorPlan, SponsorPrices, SponsorTaken, Tongue } from "./me";

/** The three on the site itself, which can be had together for less. */
export const SITE: SponsorPlace[] = ["table", "rail", "blog"];
export const PLACES: SponsorPlace[] = [...SITE, "github"];
export const isPlace = (v: unknown): v is SponsorPlace => PLACES.includes(v as SponsorPlace);

/** Who can be shown no sponsors (SponsorPrices.hides). Somebody without a login always sees them. */
export const PAID: ProPlan[] = ["day", "month", "year"];
export const PLANS: SponsorPlan[] = ["free", "trial", ...PAID];

const DAY = 86400_000;
/** Days are counted in UTC, for everybody alike. */
export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => dayOf(Date.parse(`${day}T00:00:00Z`) + n * DAY);
export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && dayOf(Date.parse(`${s}T00:00:00Z`)) === s;
/** From one day to another: 0 for the same one. */
export const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
export const lastDay = (start: string) => addDays(start, SPONSOR.days - 1);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "11 January", or with the year when it is not this one. */
export function dayWords(day: string, lang: Tongue, today = dayOf(Date.now())): string {
  const [y, m, d] = day.split("-").map(Number), far = day.slice(0, 4) !== today.slice(0, 4);
  return lang === "zh" ? `${far ? `${y} 年 ` : ""}${m} 月 ${d} 日` : `${d} ${MONTHS[m - 1]}${far ? ` ${y}` : ""}`;
}

/** The time by which we promised to answer: so many working days later. */
export function answerBy(at: number): number {
  let t = at;
  for (let left = SPONSOR.answerDays; left > 0;) { t += DAY; if (![0, 6].includes(new Date(t).getUTCDay())) left--; }
  return t;
}

/** What is taken in the way of `places` from `start` on, the one that ends last. */
const inTheWay = (taken: SponsorTaken[], places: SponsorPlace[], start: string) =>
  taken.filter((t) => places.includes(t.place) && t.start <= lastDay(start) && t.ends >= start).sort((a, b) => (a.ends < b.ends ? 1 : -1))[0];
export const isFree = (taken: SponsorTaken[], places: SponsorPlace[], start: string) => !inTheWay(taken, places, start);
/** The first day from `from` on that all the places are free from, for a whole sponsorship. */
export function firstFree(taken: SponsorTaken[], places: SponsorPlace[], from: string): string {
  let day = from;
  for (let t = inTheWay(taken, places, day); t; t = inTheWay(taken, places, day)) day = addDays(t.ends, 1);
  return day;
}

/** What places cost one by one. */
const sumOf = (p: SponsorPrices, places: SponsorPlace[]) => places.reduce((n, x) => n + p.places[x].price, 0);
/** The three on the site together cost less than each on its own, while that is offered. Anything else is added to it. */
export function priceOf(p: SponsorPrices, places: SponsorPlace[]): number {
  const sum = sumOf(p, places), site = sumOf(p, SITE);
  return p.all.open && SITE.every((x) => places.includes(x)) ? sum - site + Math.min(site, p.all.price) : sum;
}
/**
 * What places cost together, what the same ones cost one by one, and the difference. Null while there is nothing to save,
 * so a price is only ever crossed out when somebody would really pay it.
 */
export function dealOf(p: SponsorPrices, places = SITE): { price: number; was: number; saved: number; percent: number } | null {
  const price = priceOf(p, places), was = sumOf(p, places), saved = was - price;
  return places.every((x) => p.places[x].open) && saved > 0 ? { price, was, saved, percent: Math.round((saved / was) * 100) } : null;
}

// ---------------------------------------------------------------- the words

export const letters = (s: string) => [...s].length;
/** One line without what cannot be seen: control letters, and marks that turn the direction of the text around it. */
export const cleanLine = (v: unknown) => (typeof v === "string" ? v.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim() : "");

/** A sponsor's link as it will be opened, or null: https, a real host name, no login in it. */
export function cleanLink(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s || s.length > SPONSOR.url || /\s/.test(s)) return null;
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`);
    const named = /^([a-z\d-]+\.)+([a-z]{2,}|xn--[a-z\d-]+)$/i.test(u.hostname);
    return u.protocol === "https:" && named && !u.port && !u.username && !u.password && u.href.length <= SPONSOR.url ? u.href : null;
  } catch {
    return null;
  }
}
export const hostOf = (href: string) => { try { return new URL(href).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** What is wrong with the words, field by field; empty when nothing is. One of the two lines is enough: we write the other. */
export function wrongWords(w: { name: string; line: string; zh: string; url: string }): Partial<Record<"name" | "line" | "zh" | "url", string>> {
  return {
    ...(!w.name ? { name: "Give the name of the product." } : letters(w.name) > SPONSOR.name ? { name: `At most ${SPONSOR.name} letters.` } : {}),
    ...(!w.line && !w.zh ? { line: "Say in one line what it does." } : letters(w.line) > SPONSOR.line ? { line: `At most ${SPONSOR.line} letters.` } : {}),
    ...(letters(w.zh) > SPONSOR.line ? { zh: `At most ${SPONSOR.line} letters.` } : {}),
    ...(!cleanLink(w.url) ? { url: "Give a full address that starts with https://" } : {}),
  };
}

/** The kind of picture some bytes are, by how they begin; null for anything we do not show. */
export function pictureType(b: Uint8Array): string | null {
  const is = (at: number, ...x: number[]) => x.every((v, i) => b[at + i] === v);
  if (is(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (is(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}
