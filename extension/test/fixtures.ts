import type { Brief } from "../../src/brief";
import type { TermIndex } from "../../src/types";
import type { Reading } from "../src/model";

export const brief: Brief = {
  term: "chatgpt dots", verdict: "WATCH", score: 37.1, reasons: "first entrant 9 days ago; leader 64 users, 7/day; no follower yet",
  host: "chatgpt", category: "productivity/tools", matched: 3, entrants: 1, wave_days: 9, days_left: 5, closes_by: "age",
  rivals: [
    { id: "a".repeat(32), name: "ChatGPT Dots for Chrome", users: 64, age: 9, rating: null, ratings: 0, updated_days: 2, site: null, publisher: "x", publisher_id: "p1" },
    { id: "b".repeat(32), name: "Dots Helper", users: 12, age: 200, rating: 4.1, ratings: 7, updated_days: 30, site: "https://d.example", publisher: "y", publisher_id: "p2" },
  ],
  weak: ["The leader has 0 ratings: little proof that people like it.", "The leader has no website: the store listing is its only presence."],
  hints: ["export", "agent"], flags: [], gap: null, pace: 7.1, big: 0, entrant_users: 64, follower_pace: null,
};

export const idx: TermIndex = {
  "chatgpt dots": { "2026-12-12": [1, 20, 20, 0, "W", 30], "2026-12-16": [1, 40, 40, 0, "W", 34], "2026-12-20": [1, 64, 64, 0, "W", 37.1] },
  "local ai privacy": { "2026-12-20": [4, 6, 2, 0, "W", 34.7] },
};

export const reading: Reading = {
  term: "chatgpt dots", source: "scan", day: "2026-12-20", status: "New", early: 37, verdict: "WATCH", daysLeft: 5,
  age: 9, firstSeen: "2026-12-11", entrants: 1, matched: 3, leader: { name: "ChatGPT Dots for Chrome", users: 64 },
  growth: { pct: 220, days: 8 }, pace: 7.1,
  rivals: [{ id: "a".repeat(32), name: "ChatGPT Dots for Chrome", users: 64, launched: "2026-12-11" }],
  weak: ["The leader has no website: the store listing is its only presence."], hints: ["export"], flags: [], gap: null,
};
