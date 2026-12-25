/**
 * The landing page's examples a visitor can try (src/landing.ts): a handful of keywords that are made up, so the
 * page always has one of each call to show whatever the day's scan found. Only what the store would show is
 * written here (who launched when, with how many users); the call, its reasons, the status, the days left and the
 * build prompt are worked out by the same rules the scan uses (judge.ts, brief.ts), so the examples cannot say
 * something the product would not.
 */
import { makeBrief, type Brief } from "./brief";
import { SITES } from "./config";
import { judge } from "./judge";
import { sitePanel, type SitePanel } from "./sitepanel";
import type { SiteItem } from "./sites";
import type { Stat, Verdict } from "./types";

/** The day the examples pretend to be scanned on. */
export const SAMPLE_DAY = "2026-12-21";

/** [extension name, users, days since launch] */
type Ext = [string, number, number];
interface Seed {
  term: string;
  exts: Ext[];
  /** extensions with the keyword that already have 10,000+ users (they are older than the wave) */
  big?: Ext[];
  /** users of the new extensions on the six scans up to SAMPLE_DAY */
  users: number[];
}

const SEEDS: Seed[] = [
  { term: "lumen chat export", exts: [["Lumen Chat Export: save chats as Markdown", 520, 3], ["Export for Lumen", 180, 2]], users: [0, 0, 0, 140, 430, 700] },
  { term: "orbit sidebar", exts: [["Orbit Sidebar Remover", 340, 1]], users: [0, 0, 0, 0, 0, 340] },
  { term: "reel captions offline", exts: [["Reel Captions Offline", 320, 8], ["Offline Captions for Reels", 60, 5]], users: [150, 200, 240, 290, 340, 380] },
  { term: "meet notes local", exts: [["Meet Notes, kept local", 90, 2]], users: [0, 0, 0, 0, 40, 90] },
  { term: "inbox snooze rules", exts: [["Inbox Snooze Rules", 700, 9], ["Snooze Rules Lite", 12, 6]], users: [520, 580, 630, 670, 700, 712] },
  { term: "quiet new tab", exts: [["Quiet New Tab", 40, 12]], users: [24, 28, 31, 35, 38, 40] },
  { term: "recipe unit converter", exts: [["Recipe Unit Converter", 1900, 31], ["Cups to Grams", 260, 20]], users: [1700, 1820, 1930, 2040, 2110, 2160] },
  { term: "pdf to markdown", exts: [["PDF to Markdown Mini", 45, 6]], big: [["PDF to Markdown Pro", 48000, 400], ["Markdown from PDF", 12000, 260]], users: [10, 18, 26, 33, 40, 45] },
  { term: "tab timer pomodoro", exts: [["Tab Timer Pomodoro", 4200, 60], ...Array.from({ length: 11 }, (_, i): Ext => [`Pomodoro Tab Timer ${i + 2}`, 900 - i * 70, 50 - i * 3])], users: [9200, 9500, 9800, 10100, 10300, 10480] },
  { term: "invoice sticker pack", exts: Array.from({ length: 9 }, (_, i): Ext => [`Invoice Sticker Pack ${i + 1}`, [9, 6, 5, 3, 3, 2, 1, 0, 0][i]!, 4 + (i % 3)]), users: [0, 0, 6, 15, 23, 29] },
];

export interface Sample {
  term: string;
  /** what the store would show for it: the rules' input */
  stat: Stat;
  v: Verdict;
  brief: Brief;
  /** users of the new extensions, a scan a day, the last on SAMPLE_DAY */
  days: { day: string; v: number }[];
}

const DAY = 864e5;

function stat(s: Seed): Stat {
  const row = ([name, users, age]: Ext, i: number) => ({ id: `sample-${s.term.replace(/\W+/g, "-")}-${i}`, name, users, age, rel: true, reln: true, site: null });
  const rows = [...(s.big ?? []), ...s.exts].map(row);
  const fresh = s.exts, all = rows.map((r) => r.users);
  return {
    q: s.term, n: rows.length, n_rel: rows.length, max_rel: Math.max(...all), big_rel: all.filter((u) => u >= 10000).length, max_all: Math.max(...all),
    n_new: fresh.length, new_users: fresh.reduce((a, e) => a + e[1], 0), new_max: Math.max(...fresh.map((e) => e[1])), min_age: Math.min(...fresh.map((e) => e[2])), rows,
  };
}

/** The examples, in the order they are written above. */
export function samples(): Sample[] {
  const end = Date.parse(SAMPLE_DAY + "T00:00:00Z");
  return SEEDS.map((seed) => {
    const s = stat(seed), v = judge(s);
    const days = seed.users.map((u, i) => ({ day: new Date(end - (seed.users.length - 1 - i) * DAY).toISOString().slice(0, 10), v: u }));
    return { term: seed.term, stat: s, v, brief: makeBrief(s, {}, v, end / 1000), days };
  });
}

/** The website the extension's panel is shown for on the landing page. Nobody can own a .example name, so it is plainly made up. */
export const SAMPLE_SITE = "lumen.example";
/** [name, users, users 30 days ago, launched, last update, rating, ratings] */
const SITE_EXTS: [string, number, number | null, string, string, number, number][] = [
  ["Lumen Folders", 184000, 183100, "2023-04-11", "2025-02-02", 4.4, 912], ["Export for Lumen", 52000, 48800, "2024-06-20", "2026-12-02", 4.6, 340], ["Lumen Dark Mode", 31000, 31200, "2023-09-14", "2026-08-19", 2.9, 128],
  ["Lumen Prompt Library", 17500, 12900, "2026-03-03", "2026-12-15", 4.7, 96], ["Voice Input for Lumen", 8200, 8300, "2024-01-25", "2025-06-30", 3.1, 61], ["Lumen Table Copy", 4100, 2600, "2026-10-08", "2026-12-11", 4.8, 22], ["Lumen Shortcuts", 1900, 1200, "2026-11-06", "2026-12-18", 4.5, 14],
  ["Tidy Lumen Sidebar", 640, null, "2026-12-01", "2026-12-16", 5, 3],
];
/** What the panel says of it, by the rules it goes by for a real one. */
export function sampleSite(): SitePanel {
  const now = Date.parse(SAMPLE_DAY + "T00:00:00Z"), id = (i: number) => `sample-site-${i}`;
  const items = SITE_EXTS.map(([name, users, before, created, updated], i): SiteItem => ({ id: id(i), name, users, created, updated, gain: before === null ? null : users - before }));
  const rated = SITE_EXTS.map(([, , , , , rating, ratings], i) => ({ id: id(i), rating, ratings }));
  return sitePanel({ row: { site: SAMPLE_SITE, parent: null, parts: null }, items, near: [] }, { rated, gone: [{ id: id(items.length), name: "Lumen Sync", users: 12000, day: "2026-11-28" }] },
    SAMPLE_SITE, { read: 1, store: 1, day: SAMPLE_DAY, ready: true, at: 0 }, SITES.first, now);
}

/** The rules' input of an example, for a test to judge again. */
export const statOf = (x: Sample): Stat => x.stat;
