/**
 * The home page's data (/data/today.json), from the whole store as the build knows it:
 *
 * - platforms: for each platform an extension can be built for (named in the extension's name), how
 *   many launched in the last TODAY.launchDays and how many of those already have TODAY.hitUsers+ users;
 * - rising: extensions launched in that window that already have TODAY.hitUsers+ users;
 * - open: old needs left open, extensions with TODAY.openUsers to TODAY.openMax users and no update for
 *   GAP.staleDays, or a rating under GAP.lowRating, and the ones that left the store on the latest scan
 *   (bigger ones are household names: their users do not move for a better copy);
 * - moves: extensions read again on the latest scan whose user count moved a step since the reading before.
 *
 * A platform is found by its words in the extension's name, so "Notifier for WhatsApp" is a WhatsApp
 * extension and one that only says it in its summary is not. Every list keeps its biggest rows overall
 * and the biggest of each platform, so the page can narrow to one platform without loading more.
 */
import { GAP } from "./config";
import { toks } from "./check";
import type { CatalogItem, Gap } from "./types";

export const TODAY = { launchDays: 90, hitUsers: 1000, openUsers: 10_000, openMax: 1_000_000, minLaunches: 100, keepAll: 40, keepEach: 8, moves: 8, shown: 12 };

/** The platforms, by the words that name them in an extension's name (each a whole word or words). */
export const PLATFORMS: { key: string; label: string; words: string[] }[] = [
  { key: "youtube", label: "YouTube", words: ["youtube"] },
  { key: "chatgpt", label: "ChatGPT", words: ["chatgpt", "openai"] },
  { key: "linkedin", label: "LinkedIn", words: ["linkedin"] },
  { key: "amazon", label: "Amazon", words: ["amazon"] },
  { key: "gmail", label: "Gmail", words: ["gmail"] },
  { key: "whatsapp", label: "WhatsApp", words: ["whatsapp"] },
  { key: "claude", label: "Claude", words: ["claude"] },
  { key: "gemini", label: "Gemini", words: ["gemini"] },
  { key: "instagram", label: "Instagram", words: ["instagram"] },
  { key: "twitter", label: "Twitter / X", words: ["twitter", "tweet", "tweets", "x com"] },
  { key: "github", label: "GitHub", words: ["github"] },
  { key: "tiktok", label: "TikTok", words: ["tiktok"] },
  { key: "shopify", label: "Shopify", words: ["shopify"] },
  { key: "facebook", label: "Facebook", words: ["facebook"] },
  { key: "twitch", label: "Twitch", words: ["twitch"] },
  { key: "etsy", label: "Etsy", words: ["etsy"] },
  { key: "ebay", label: "eBay", words: ["ebay"] },
  { key: "meet", label: "Google Meet", words: ["google meet", "gmeet"] },
  { key: "reddit", label: "Reddit", words: ["reddit"] },
  { key: "discord", label: "Discord", words: ["discord"] },
  { key: "notion", label: "Notion", words: ["notion"] },
  { key: "sheets", label: "Google Sheets", words: ["google sheets", "gsheets"] },
  { key: "docs", label: "Google Docs", words: ["google docs"] },
  { key: "netflix", label: "Netflix", words: ["netflix"] },
  { key: "spotify", label: "Spotify", words: ["spotify"] },
  { key: "zoom", label: "Zoom", words: ["zoom us", "zoom meeting", "zoom meetings"] },
  { key: "canvas", label: "Canvas", words: ["canvas lms", "instructure"] },
  { key: "pinterest", label: "Pinterest", words: ["pinterest"] },
  { key: "telegram", label: "Telegram", words: ["telegram"] },
  { key: "aliexpress", label: "AliExpress", words: ["aliexpress"] },
];

/** The platforms an extension's name names. */
export function platformsOf(name: string): string[] {
  const s = ` ${toks(name).join(" ")} `;
  return PLATFORMS.filter((p) => p.words.some((w) => s.includes(` ${w} `))).map((p) => p.key);
}

export interface Platform { key: string; label: string; /** listed extensions that name it */ n: number; /** of those, launched in the window */ n90: number; /** of those, at TODAY.hitUsers+ users */ hit: number; /** big ones left open */ open: number }
export interface TodayItem {
  id: string; name: string; users: number;
  /** days since launch */
  age: number | null;
  /** days since the last update, when known */
  upd: number | null;
  rating: number | null; ratings: number | null;
  /** how many listed extensions its publisher has */
  pubN: number;
  site: string | null;
  hosts: string[];
}
export interface OpenItem extends TodayItem { why: "stale" | "low" | "gone" }
export interface Move { id: string; name: string; from: number; to: number; age: number | null; hosts: string[] }
/** What the Today page shows of it, for one platform or for all (/api/today): the first of each list, and how many it has. */
export type TodayAnswer = Pick<Today, "day" | "n90" | "hit" | "platforms" | "rising" | "open"> & { host: string; counts: { rising: number; open: number } };
export function todayPage(t: Today, host: string): TodayAnswer {
  const on = <T extends { hosts: string[] }>(rows: T[]) => (host ? rows.filter((x) => x.hosts.includes(host)) : rows), rising = on(t.rising), open = on(t.open);
  return { day: t.day, n90: t.n90, hit: t.hit, platforms: t.platforms, host, counts: { rising: rising.length, open: open.length }, rising: rising.slice(0, TODAY.shown), open: open.slice(0, TODAY.shown) };
}
export interface Today {
  day: string;
  /** listed extensions launched in the window, and of those at TODAY.hitUsers+ users */
  n90: number; hit: number;
  platforms: Platform[];
  rising: TodayItem[];
  open: OpenItem[];
  /** extensions read on this scan and on an earlier one, and the ones whose count moved */
  compared: number; up: Move[]; down: Move[];
}

const daysSince = (t: number | null | undefined, now: number) => (t ? Math.max(0, Math.floor((now - t) / 86400)) : null);

/** The biggest rows overall and the biggest of each platform, biggest first, each row once. */
function keep<T extends { id: string; users: number; hosts: string[] }>(rows: T[], all = TODAY.keepAll, each = TODAY.keepEach): T[] {
  const sorted = [...rows].sort((a, b) => b.users - a.users);
  const ids = new Set(sorted.slice(0, all).map((x) => x.id));
  for (const p of PLATFORMS) for (const x of sorted.filter((r) => r.hosts.includes(p.key)).slice(0, each)) ids.add(x.id);
  return sorted.filter((x) => ids.has(x.id));
}

/**
 * The home page's data. `listed` is every extension still in the store with its newest reading, `gone`
 * the openings the latest scan found (only its delisted ones are used), `before` the reading each
 * extension read on that scan had before it (see previousUsers).
 */
export function today(day: string, listed: Iterable<CatalogItem>, gone: Gap[], before: Map<string, number>, readToday: Map<string, number>): Today {
  const now = Date.parse(day + "T00:00:00Z") / 1000;
  const items = [...listed];
  const pubN = new Map<string, number>();
  for (const x of items) if (x.pub?.id) pubN.set(x.pub.id, (pubN.get(x.pub.id) ?? 0) + 1);
  const row = (x: CatalogItem, hosts = platformsOf(x.name)): TodayItem => ({
    id: x.id, name: x.name, users: x.users ?? 0, age: daysSince(x.created, now), upd: daysSince(x.updated, now),
    rating: x.rating == null ? null : Math.round(x.rating * 10) / 10, ratings: x.nr ?? null, pubN: x.pub?.id ? pubN.get(x.pub.id) ?? 1 : 1, site: x.site, hosts,
  });

  const stats = new Map(PLATFORMS.map((p) => [p.key, { n: 0, n90: 0, hit: 0, open: 0 }]));
  let n90 = 0, hit = 0;
  const rising: TodayItem[] = [], open: OpenItem[] = [];
  for (const x of items) {
    const hosts = platformsOf(x.name), users = x.users ?? 0;
    const young = !!x.created && now - x.created <= TODAY.launchDays * 86400, made = young && users >= TODAY.hitUsers;
    const sized = users >= TODAY.openUsers && users <= TODAY.openMax;
    const stale = sized && !!x.updated && now - x.updated >= GAP.staleDays * 86400;
    const low = sized && x.rating != null && (x.nr ?? 0) >= GAP.minRatings && x.rating < GAP.lowRating;
    if (young) n90++;
    if (made) { hit++; rising.push(row(x, hosts)); }
    if (stale || low) open.push({ ...row(x, hosts), why: low ? "low" : "stale" });
    for (const h of hosts) {
      const s = stats.get(h)!;
      s.n++;
      if (young) s.n90++;
      if (made) s.hit++;
      if (stale || low) s.open++;
    }
  }
  for (const g of gone) {
    if (g.kind !== "delisted" || g.users < TODAY.hitUsers || open.some((o) => o.id === g.id)) continue;
    open.push({ id: g.id, name: g.name, users: g.users, age: null, upd: null, rating: null, ratings: null, pubN: 1, site: null, hosts: platformsOf(g.name), why: "gone" });
  }

  const known = new Map(items.map((x) => [x.id, x]));
  const moves: Move[] = [];
  for (const [id, to] of readToday) {
    const from = before.get(id), x = known.get(id);
    if (from === undefined || from === to || !x) continue;
    moves.push({ id, name: x.name, from, to, age: daysSince(x.created, now), hosts: platformsOf(x.name) });
  }
  const gain = (m: Move) => m.to - m.from;
  return {
    day, n90, hit,
    platforms: PLATFORMS.map((p) => ({ key: p.key, label: p.label, ...stats.get(p.key)! })).filter((p) => p.n90 >= TODAY.minLaunches)
      .sort((a, b) => b.hit / b.n90 - a.hit / a.n90 || b.n90 - a.n90),
    rising: keep(rising),
    // the ones that just left the store first: they are news; then the biggest
    open: [...open.filter((o) => o.why === "gone"), ...keep(open.filter((o) => o.why !== "gone"))],
    compared: [...readToday.keys()].filter((id) => before.has(id)).length,
    up: moves.filter((m) => gain(m) > 0).sort((a, b) => gain(b) - gain(a)).slice(0, TODAY.moves),
    down: moves.filter((m) => gain(m) < 0).sort((a, b) => gain(a) - gain(b)).slice(0, TODAY.moves),
  };
}
