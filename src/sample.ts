/**
 * The landing page's examples a visitor can try (src/landing.ts): a handful of keywords that are made up, so the
 * page always has one of each call to show whatever the day's scan found. Only what the store would show is
 * written here (who launched when, with how many users); the call, its reasons, the status, the days left and the
 * build prompt are worked out by the same rules the scan uses (judge.ts, brief.ts), so the examples cannot say
 * something the product would not.
 */
import { makeBrief, type Brief } from "./brief";
import { judge } from "./judge";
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

/** The rules' input of an example, for a test to judge again. */
export const statOf = (x: Sample): Stat => x.stat;
