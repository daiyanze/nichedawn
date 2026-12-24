/**
 * Judge each scanned term: GO (start building now), WATCH (look by hand) or SKIP, with the reasons.
 *
 * Version 2 of the rules (JUDGE.rule), since December 2026: what decides is whether new extensions with the term are
 * being installed, not how new the term is. It comes from a replay of 48 weekly scans over the year before, 1,405 terms:
 * of the extensions launched in the 30 days after a term was called GO or WATCH by these rules, 13 of 102 reached 1,000
 * users; after a SKIP, 27 of 740. User counts of past days had to be estimated from today's by even growth, so read the
 * difference as a direction, not as a promise.
 * - A new extension is growing when it has the term in its name, 100+ users and 10+ of them a day since launch.
 * - Without one, being early was worth nothing: of 87 launches into terms at most 14 days old, 1 reached 1,000 users.
 * - With one, launches did as well up to day 45 of a wave as in its first two weeks (13%), and half as well after that.
 * - An extension from before the wave with 10,000+ users means the term is taken. This one is not backed by the replay: it
 *   is kept because common words always have something new growing under them.
 * - Many new entrants with almost no users is generated spam (bank statement, wcag 2.2, table list), unless two grow.
 * - One publisher with 0 users is noise, not a wave ("brief", "sport" on 2026-12-15).
 * - Some categories are off-limits: downloaders, DRM, social exports (terms of service risk), VPN/ad block.
 * - Things the owner cannot test (hardware, a specific printer) need a human decision.
 *
 * Version 1 skipped every term more than 14 days old, and called next to nothing.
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

/** The publishers with a new extension that is growing: the term in its name, J.growUsers users and J.followerPace a day. `small` leaves out those at J.takenUsers. */
export function growers(ents: Row[], small = false): number {
  const g = ents.filter((r) => r.reln && r.users >= J.growUsers && pace(r) >= J.followerPace && !(small && r.users >= J.takenUsers));
  return new Set(g.map((r) => r.pub || r.site || r.id || r.name)).size;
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
  // beside an extension of the wave that already has 10,000 users, others must grow too
  const growing = growers(ents), beside = growers(ents, true);
  const old = s.big_rel > ents.filter((r) => r.users >= J.takenUsers).length;
  const taken = old || (s.big_rel > 0 && !beside);

  const parts = earlyParts(waveDays, lpace, fpace, ents.length);
  const out = (verdict: VerdictKind, score: number): Verdict => ({
    verdict,
    score: r1(score),
    term: q,
    reasons: reasons.join("; "),
    status: statusOf({ big: taken ? s.big_rel : 0, reasons: reasons.join("; "), entrants: ents.length, age: waveDays, pace: lpace, growing }),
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
    growing,
    rule: J.rule,
  });

  // hard stops
  const hit = has(q, OFF_LIMITS);
  if (hit.length) {
    reasons.push("off-limits category: " + hit.join(", "));
    return out("SKIP", 0);
  }
  if (taken) {
    reasons.push(`taken: ${s.big_rel} relevant extension(s) with ${J.takenUsers}+ users`);
    return out("SKIP", 0);
  }
  if (!ents.length) {
    reasons.push("no new relevant entrants: no sign of a wave");
    return out("SKIP", 0);
  }
  const median = [...users].sort((a, b) => a - b)[Math.floor(users.length / 2)];
  const spam = ents.length >= J.spamMinEntrants && median < J.spamMedianUsers;
  if (spam && growing < J.growPublishers) {
    reasons.push(`spam pattern: ${ents.length} entrants, median users ${median}`);
    return out("SKIP", 0);
  }
  if (total === 0 && new Set(ents.map((r) => r.site || r.name)).size <= 1) {
    reasons.push("noise: one publisher, 0 users");
    return out("SKIP", 0);
  }
  if (!growing) {
    reasons.push(`nothing growing: no new extension has ${J.growUsers}+ users and gains ${J.followerPace}+ a day`);
    return out("SKIP", 0);
  }

  // people are installing: Build now when nothing speaks against it, Watch with what does otherwise
  reasons.push(`growing: ${growing} ${growing === 1 ? "publisher" : "publishers"} with ${J.growUsers}+ users and ${J.followerPace}+ a day`);
  reasons.push(`first entrant ${waveDays} days ago`);
  reasons.push(`leader ${users[0]} users, ${Math.round(lpace)}/day`);
  const but: string[] = [];
  if (growing < J.growPublishers) but.push("only one is growing");
  if (waveDays > J.lateDays) but.push(`more than ${J.lateDays} days old`);
  if (s.big_rel > 0) but.push(`one already has ${J.takenUsers}+ users`);
  if (spam) but.push("most entrants have almost no users");
  const device = has(q, NEEDS_DEVICE);
  if (device.length) but.push("needs a device to test: " + device.join(", "));
  reasons.push(...but);
  return out(but.length ? "WATCH" : "GO", earlyScore(waveDays, lpace, fpace, ents.length));
}

const ORDER: Record<VerdictKind, number> = { GO: 0, WATCH: 1, SKIP: 2 };

export function judgeAll(page1: Stat[]): Verdict[] {
  return page1.map(judge).sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || b.score - a.score);
}

export const COLS: (keyof Verdict)[] = ["verdict", "score", "term", "reasons", "wave_days", "newest_days", "entrants",
  "leader", "leader_pace", "best_follower_pace", "max_users_relevant", "n_10k_plus",
  "status", "early", "s_early", "s_growth", "s_followers", "tags", "growing", "rule"];
