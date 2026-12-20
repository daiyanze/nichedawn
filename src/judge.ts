/**
 * Judge each scanned term: GO (start building now), WATCH (look by hand) or SKIP, with the reasons.
 *
 * The rules come from what was observed in the store in 2026-11/12:
 * - Timing decides. On the WhatsApp sound-sticker wave, extensions published on day 0 to 1 reached
 *   6,000 to 30,000 users in about two weeks; ones 4+ days late stayed under 110. "Remove Google
 *   Sidebar" (9 days after the feature) got 4,000 in 15 days; later copies got 8 to 17.
 * - A relevant extension with 10,000+ users on page 1 means the term is taken.
 * - If followers cannot grow, the wave is closed even when the leader is big
 *   ("MakerWorld to <printer>": leader 5,000 in 50 days, followers 2 to 61 users after 3 to 11 days).
 * - Many new entrants with almost no users is generated spam (bank statement, wcag 2.2, table list).
 * - A crowded category is late (usage meters: about ten each, top 3,000 to 5,000).
 * - One publisher with 0 users is noise, not a wave ("brief", "sport" on 2026-12-15).
 * - Some categories are off-limits: downloaders, DRM, social exports (terms of service risk), VPN/ad block.
 * - Things the owner cannot test (hardware, a specific printer) need a human decision.
 */
import { JUDGE as J, NEEDS_DEVICE, OFF_LIMITS } from "./config";
import { entrants } from "./check";
import { earlyParts, earlyScore, statusOf, tagsOf } from "./score";
import type { Row, Stat, Verdict, VerdictKind } from "./types";

const pace = (r: Row) => r.users / Math.max(r.age ?? 0, 1);

export function has(term: string, words: string[]): string[] {
  const t = ` ${term.toLowerCase()} `;
  return words.filter((w) => t.includes(` ${w}`) || (t.includes(w) && w.includes(" ")));
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function judge(s: Stat): Verdict {
  const q = s.q;
  const ents = entrants(s);
  const users = ents.map((r) => r.users);
  const waveDays = Math.max(0, ...ents.map((r) => r.age ?? 0));
  const newest = ents.length ? Math.min(...ents.map((r) => r.age ?? 0)) : null;
  const leader = ents[0];
  const followers = ents.slice(1);
  const fpace = Math.max(0, ...followers.map(pace));
  const lpace = leader ? pace(leader) : 0;
  const total = users.reduce((a, b) => a + b, 0);
  const reasons: string[] = [];

  const parts = earlyParts(waveDays, lpace, fpace, ents.length);
  const out = (verdict: VerdictKind, score: number): Verdict => ({
    verdict,
    score: r1(score),
    term: q,
    reasons: reasons.join("; "),
    status: statusOf({ big: s.big_rel, reasons: reasons.join("; "), entrants: ents.length, age: waveDays, pace: lpace }),
    early: earlyScore(waveDays, lpace, fpace, ents.length),
    s_early: parts.early,
    s_growth: parts.growth,
    s_followers: parts.followers,
    tags: tagsOf({ term: q, entrants: ents.length, publishers: new Set(ents.map((r) => r.site || r.name)).size, followerPace: fpace }).join("|"),
    wave_days: waveDays,
    newest_days: newest,
    entrants: ents.length,
    leader: leader ? `${leader.name.slice(0, 50)} (${leader.users}, ${leader.age}d)` : "",
    leader_pace: r1(lpace),
    best_follower_pace: r1(fpace),
    max_users_relevant: s.max_rel,
    n_10k_plus: s.big_rel,
  });

  // hard stops
  let hit = has(q, OFF_LIMITS);
  if (hit.length) {
    reasons.push("off-limits category: " + hit.join(", "));
    return out("SKIP", 0);
  }
  if (s.big_rel > 0) {
    reasons.push(`taken: ${s.big_rel} relevant extension(s) with ${J.takenUsers}+ users`);
    return out("SKIP", 0);
  }
  if (!ents.length) {
    reasons.push("no new relevant entrants: no sign of a wave");
    return out("SKIP", 0);
  }
  const median = [...users].sort((a, b) => a - b)[Math.floor(users.length / 2)];
  if (ents.length >= J.spamMinEntrants && median < J.spamMedianUsers) {
    reasons.push(`spam pattern: ${ents.length} entrants, median users ${median}`);
    return out("SKIP", 0);
  }
  if (ents.length >= J.crowdedEntrants && users[0] >= J.crowdedLeader) {
    reasons.push(`crowded: ${ents.length} entrants, leader ${users[0]}`);
    return out("SKIP", 0);
  }
  if (total < J.minSignalUsers && waveDays > J.lateDays) {
    reasons.push(`no demand: new entrants total ${total} users after ${waveDays} days`);
    return out("SKIP", 0);
  }
  if (total === 0 && new Set(ents.map((r) => r.site || r.name)).size <= 1) {
    reasons.push("noise: one publisher, 0 users");
    return out("SKIP", 0);
  }

  // timing: the window closes fast
  if (waveDays > J.freshDays && users[0] >= J.lateLeader) {
    reasons.push(`late: first entrant ${waveDays} days ago and the leader already has ${users[0]}`);
    return out("SKIP", 0);
  }
  if (waveDays > J.lateDays) {
    reasons.push(`late: first entrant ${waveDays} days ago`);
    return out("SKIP", 0);
  }
  if (followers.length && fpace < J.followerPace && waveDays > J.freshDays) {
    reasons.push(`followers stuck (${fpace.toFixed(1)}/day)`);
    return out("SKIP", 0);
  }

  // score what is left: freshness + leader pace + room for followers
  let score = (40 * Math.max(0, J.lateDays - waveDays)) / J.lateDays;
  reasons.push(`first entrant ${waveDays} days ago`);
  score += 40 * Math.min(lpace / J.leaderPace, 1);
  reasons.push(`leader ${users[0]} users, ${Math.round(lpace)}/day`);
  if (!followers.length) {
    score += 20;
    reasons.push("no follower yet");
  } else if (fpace >= J.followerPace) {
    score += 20;
    reasons.push(`followers grow too (${Math.round(fpace)}/day)`);
  }

  let verdict: VerdictKind;
  if (waveDays <= J.freshDays && (lpace >= J.leaderPace || total >= J.minSignalUsers)) verdict = "GO";
  else if (score >= 30) verdict = "WATCH";
  else {
    verdict = "SKIP";
    reasons.push("weak signal");
  }
  hit = has(q, NEEDS_DEVICE);
  if (hit.length && verdict === "GO") {
    verdict = "WATCH";
    reasons.push("needs a device to test: " + hit.join(", "));
  }
  return out(verdict, score);
}

const ORDER: Record<VerdictKind, number> = { GO: 0, WATCH: 1, SKIP: 2 };

export function judgeAll(page1: Stat[]): Verdict[] {
  return page1.map(judge).sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || b.score - a.score);
}

export const COLS: (keyof Verdict)[] = ["verdict", "score", "term", "reasons", "wave_days", "newest_days", "entrants",
  "leader", "leader_pace", "best_follower_pace", "max_users_relevant", "n_10k_plus",
  "status", "early", "s_early", "s_growth", "s_followers", "tags"];
