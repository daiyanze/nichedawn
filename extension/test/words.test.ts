import { expect, test } from "bun:test";
import type { Status } from "../../src/score";
import { buildBrief, conclusion } from "../src/words";
import { reading } from "./fixtures";

test("the conclusion follows the status and carries the numbers", () => {
  expect(conclusion(reading, "en")).toBe("A new term: the first extension launched 9 days ago, 1 entered so far and the leader has 64 users. About 5 days left before a launch counts as late.");
  expect(conclusion(reading, "zh")).toBe("新词：第一个插件 9 天前上架，已有 1 个进场，领头者 64 用户。按规则窗口期约剩 5 天。");
  const heat = { ...reading, status: "Heating" as Status, pace: 428.6, daysLeft: 0 };
  expect(conclusion(heat, "en")).toContain("gains about 429 users a day, but by the rules the window has closed");
  expect(conclusion({ ...heat, daysLeft: 3 }, "zh")).toBe("正在升温：领头的新插件每天约增 429 用户。窗口期约剩 3 天，要做就尽快。");
  expect(conclusion({ ...reading, status: "Taken", leader: { name: "Big", users: 120000 } }, "en")).toBe("An extension with 120,000 users already owns this term. Competing head on is hard.");
  expect(conclusion({ ...reading, status: "Crowded", entrants: 14 }, "zh")).toBe("最近 120 天已有 14 个插件用这个词上架，新做要有明显差异。");
  expect(conclusion({ ...reading, status: "Suspected spam" }, "en")).toContain("no signal");
  expect(conclusion({ ...reading, status: "Dormant", entrants: 0, age: null, leader: null }, "en")).toBe("No extension launched with this term in the last 120 days. Nobody is moving on it yet.");
  expect(conclusion({ ...reading, status: "Dormant", entrants: 2 }, "zh")).toBe("沉寂：2 个进场，领头者 64 用户，每天增长不到 10 个。先观察再做。");
});

test("an opening is added to the conclusion", () => {
  const r = { ...reading, status: "Taken" as Status, gap: { kind: "stale" as const, term: "chatgpt dots", id: "x", name: "Old One", users: 5000, days: 400 } };
  expect(conclusion(r, "en")).toEndWith(" Its leader Old One has had no update for 400 days.");
  expect(conclusion(r, "zh")).toEndWith("正面竞争很难。领头插件 Old One 已经 400 天没更新。");
});

test("the build brief holds the term, reading, numbers, rivals and openings, and ends with the instruction", () => {
  const en = buildBrief(reading, "en");
  expect(en).toStartWith("# Build brief: chatgpt dots\n");
  for (const s of ["daily scan of 2026-12-20", "Status: New, early score 37/100, call: Watch", "Window: about 5 days left",
    "Term age: 9 days (first entrant launched 2026-12-11)", "Entrants: 1 launched in the last 120 days, 3 extensions",
    "Leader: ChatGPT Dots for Chrome, 64 users, +220% over 8 days", "## Extensions already in",
    "- ChatGPT Dots for Chrome: 64 users, launched 2026-12-11 (https://nichedawn.ginoalex8964.workers.dev/app/item?id=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa)",
    "## Openings", "- The leader has no website", "Words rivals put next to the term: export", "/app/term?t=chatgpt%20dots"])
    expect(en).toContain(s);
  expect(en.trimEnd()).toEndWith("Design and build a Chrome extension based on the information above.");

  const zh = buildBrief(reading, "zh");
  expect(zh).toStartWith("# 构建简报：chatgpt dots\n");
  expect(zh).toContain("状态：新出现，早期分 37/100，判定：观察");
  expect(zh).toContain("领头者没有网站：商店页面是它唯一的门面。"); // the site's own Chinese
  expect(zh.trimEnd()).toEndWith("请基于以上信息设计并实现一个 Chrome 插件。");
});

test("a brief with no entrant and no rival leaves those parts out", () => {
  const empty = { ...reading, status: "Dormant" as Status, entrants: 0, age: null, firstSeen: null, daysLeft: null, leader: null, rivals: [], weak: [], hints: [], growth: null };
  const md = buildBrief(empty, "en");
  expect(md).toContain("Window: none (no new entrant yet)");
  expect(md).toContain("Term age: no entrant yet");
  expect(md).not.toContain("## Extensions already in");
  expect(md).not.toContain("## Openings");
  expect(md).not.toContain("Leader:");
});
