/**
 * The one-page brief of a term, and the prototype prompt made from it.
 *
 * Everything is put together from what the scan already read (names, users, launch and update dates,
 * ratings, publishers): no language model, no extra requests. So the brief says what can be seen in
 * the store, not what users complain about in reviews.
 */
import { GAP, HOSTS, JUDGE as J, NEEDS_DEVICE, OFF_LIMITS } from "./config";
import { entrants, toks } from "./check";
import { staleLeader } from "./gaps";
import { has } from "./judge";
import { daysLeft } from "./record";
import type { Gap, Item, Stat, Verdict, VerdictKind } from "./types";

export interface Rival {
  id: string;
  name: string;
  users: number;
  /** days since launch */
  age: number | null;
  rating: number | null;
  ratings: number | null;
  updated_days: number | null;
  site: string | null;
  publisher: string | null;
  publisher_id: string | null;
}

export interface Brief {
  term: string;
  verdict: VerdictKind;
  score: number;
  reasons: string;
  /** the well-known product the term is about, when there is one */
  host: string | null;
  category: string | null;
  /** extensions with the term in their name */
  matched: number;
  /** of those, launched in the last 120 days */
  entrants: number;
  /** days since the first of them launched, and days left before the term is too old for Build now */
  wave_days: number | null;
  days_left: number | null;
  /** the biggest extensions with the term, biggest first; the first is the leader */
  rivals: Rival[];
  /** weak points of the leader that the store data shows */
  weak: string[];
  /** words rivals put next to the term in their names: a hint at the features people offer */
  hints: string[];
  /** reasons to be careful: off-limits category, hardware needed */
  flags: string[];
  gap: Gap | null;
  /** users the leading new entrant gains a day, and relevant extensions with 10,000+ users (briefs written since 2026-12-19) */
  pace?: number;
  big?: number;
  /** users of all new entrants together, and the fastest follower's users a day (null when there is no follower) */
  entrant_users?: number;
  follower_pace?: number | null;
  /** publishers with a growing new extension, and the version of the rules (briefs written since version 2) */
  growing?: number;
  rule?: number;
}

const STOP = new Set(("for the and with your you from that this into all any new pro plus free best easy simple quick fast smart super " +
  "extension chrome browser tool tools app web page tab tabs online google helper assistant addon plugin by to of in on a an ai").split(" "));
const fmt = (n: number) => n.toLocaleString("en-US");

export function makeBrief(s: Stat, items: Record<string, Item>, v: Verdict, now: number): Brief {
  const rel = s.rows.filter((r) => r.rel && r.id).sort((a, b) => b.users - a.users);
  const rival = (r: (typeof rel)[number]): Rival => {
    const x = items[r.id!];
    return { id: r.id!, name: r.name, users: r.users, age: r.age, rating: x?.rating ?? null, ratings: x?.nr ?? null,
      updated_days: x?.updated ? Math.trunc((now - x.updated) / 86400) : null, site: r.site ?? null, publisher: x?.pub?.name ?? null, publisher_id: x?.pub?.id ?? null };
  };
  const rivals = rel.slice(0, 5).map(rival);
  const leader = rivals[0];
  const ents = entrants(s);
  const qt = new Set(toks(s.q));

  const weak: string[] = [];
  if (!leader) weak.push("No extension has this term in its name yet.");
  else {
    if (leader.users < GAP.minUsers) weak.push(`The biggest one has only ${fmt(leader.users)} users.`);
    if (leader.rating !== null && (leader.ratings ?? 0) >= 5 && leader.rating < 3.5) weak.push(`The leader is rated ${leader.rating.toFixed(1)} from ${fmt(leader.ratings!)} ratings.`);
    else if ((leader.ratings ?? 0) < 5 && leader.users >= 100) weak.push(`The leader has ${leader.ratings ?? 0} ratings: little proof that people like it.`);
    if ((leader.updated_days ?? 0) >= 180) weak.push(`The leader has had no update for ${fmt(leader.updated_days!)} days.`);
    if (!leader.site) weak.push("The leader has no website: the store listing is its only presence.");
    const who = new Set(ents.map((r) => items[r.id ?? ""]?.pub?.id || r.site || r.name));
    if (ents.length >= 2 && who.size === 1) weak.push(`All ${ents.length} new entrants come from one publisher.`);
  }

  const counts = new Map<string, number>();
  for (const r of rel) for (const w of new Set(toks(r.name))) if (w.length >= 3 && !qt.has(w) && !STOP.has(w) && !/^\d+$/.test(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  const hints = [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 8).map(([w]) => w);

  const cats = new Map<string, number>();
  for (const r of rel) { const c = items[r.id!]?.cat; if (c) cats.set(c, (cats.get(c) ?? 0) + 1); }
  const flags = [...has(s.q, OFF_LIMITS).map((w) => `Off-limits category (${w}): the store or the site it touches may not allow it.`),
    ...has(s.q, NEEDS_DEVICE).map((w) => `Needs a device to test (${w}).`)];

  const left = ents.length ? daysLeft(v.wave_days) : null;
  return {
    term: s.q, verdict: v.verdict, score: v.score, reasons: v.reasons,
    host: has(s.q, HOSTS).sort((a, b) => b.length - a.length)[0] ?? null,
    category: [...cats].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    matched: rel.length, entrants: ents.length,
    wave_days: ents.length ? v.wave_days : null,
    days_left: left,
    rivals, weak, hints, flags, gap: staleLeader(s, items, now),
    pace: ents.length ? v.leader_pace : 0, big: s.big_rel,
    entrant_users: ents.reduce((a, r) => a + r.users, 0), follower_pace: ents.length > 1 ? v.best_follower_pace : null,
    growing: v.growing, rule: v.rule,
  };
}

/**
 * A prompt to paste into a coding agent (Claude Code, Cursor, …) to get a first working version.
 * The limits in it (Manifest V3, least permissions, no data leaves the browser) are the ones that keep
 * a new extension reviewable by the store.
 */
export function prototypePrompt(b: Brief): string {
  const rivals = b.rivals.map((r) => `- ${r.name}: ${fmt(r.users)} user${r.users === 1 ? "" : "s"}${r.age !== null ? `, launched ${fmt(r.age)} days ago` : ""}${r.rating !== null && (r.ratings ?? 0) >= 5 ? `, rated ${r.rating.toFixed(1)}` : ""}${r.updated_days !== null ? `, last update ${fmt(r.updated_days)} days ago` : ""}`);
  const L: string[] = [
    `Build a Chrome extension for the search term "${b.term}".`,
    "",
    "## Context",
    `People have started searching the Chrome Web Store for "${b.term}"${b.host ? `, which is about ${b.host}` : ""}. ` +
      (b.entrants ? `${b.entrants} extension(s) with this term in the name launched in the last 120 days, the first ${b.wave_days} day(s) ago.` : "No new extension uses this term in its name yet.") +
      " Being first matters less than being better: over the past year, extensions that came weeks after the first one did about as well.",
  ];
  if (rivals.length) L.push("", "Extensions already there:", ...rivals);
  if (b.weak.length) L.push("", "What they leave open:", ...b.weak.map((w) => `- ${w}`));
  if (b.hints.length) L.push("", `Words they put next to the term in their names (a hint at the features people expect): ${b.hints.join(", ")}.`);
  L.push(
    "", "## What makes mine different",
    "[Write one or two sentences here before you run this prompt. Everyone who copies it gets the same extension otherwise.]",
    "", "## What to build",
    `1. Start by stating, in three sentences, what a person who searches "${b.term}" wants to get done, and the smallest feature set that does it. Ask me if that is unclear.`,
    "2. Then build that smallest version, working end to end. No accounts, no backend, no payments in the first version.",
    "", "## Limits",
    "- Manifest V3 only. No remotely hosted code, no eval.",
    `- Ask for the fewest permissions that work. Prefer activeTab and optional permissions${b.host ? `; limit host permissions to the pages of ${b.host}` : "; no <all_urls> unless the feature cannot work without it"}.`,
    "- No user data leaves the browser. No analytics, no tracking. Settings go in chrome.storage.",
    "- Plain TypeScript or JavaScript with a small build step. No framework unless the UI really needs one.",
    "- Selectors and page hooks for the host page go in one file, so a redesign of that page is a one-file fix.",
    "", "## Deliver",
    "- The complete source, with a README on how to load it unpacked and how to test each feature by hand.",
    `- STORE.md with the listing: a name of at most 75 characters that contains "${b.term}", a summary of at most 132 characters, a full description, the single purpose, and a justification for every permission.`,
    "- A privacy statement that matches what the code does.",
    "- A checklist for publishing: icons at 16, 48 and 128 px, one or more screenshots at 1280x800, the privacy fields of the developer dashboard, and what to check by hand before uploading.",
  );
  if (b.flags.length) L.push("", "## Careful", ...b.flags.map((f) => `- ${f}`));
  return L.join("\n") + "\n";
}
