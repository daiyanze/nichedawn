import { expect, test } from "bun:test";
import { gapText } from "../src/alerts";
import type { Gap } from "../src/types";
import { saidAlert, whyText } from "../src/why";
import { zh } from "../web/shell/zh";

const G = "users and 10+ a day";
const CASES: [string, string, string][] = [
  [`growing: 2 publishers with 100+ ${G}; first entrant 12 days ago; leader 937 users, 78/day`,
    "2 publishers have growing extensions: the biggest new one has 937 users (+78 a day), and the first came out 12 days ago.",
    "2 个发布者的插件在涨：用户最多的新插件有 937 用户（每天 +78），最早的一个在 12 天前上线。"],
  [`growing: 1 publisher with 100+ ${G}; first entrant 41 days ago; leader 1080 users, 36/day; only one is growing`,
    "Only one publisher has a growing extension: the biggest new one has 1,080 users (+36 a day), and the first came out 41 days ago.",
    "只有一个发布者的插件在涨：用户最多的新插件有 1,080 用户（每天 +36），最早的一个在 41 天前上线。"],
  [`growing: 1 publisher with 100+ ${G}; first entrant 62 days ago; leader 6000 users, 100/day; only one is growing; more than 45 days old; needs a device to test: snapmaker`,
    "Only one publisher has a growing extension, the first came out 62 days ago and it needs a device to test; the biggest new one has 6,000 users (+100 a day).",
    "只有一个发布者的插件在涨，而且最早的一个 62 天前就上线了，要有设备才能测试；用户最多的新插件有 6,000 用户（每天 +100）。"],
  [`growing: 2 publishers with 100+ ${G}; first entrant 84 days ago; leader 20000 users, 256/day; more than 45 days old; one already has 10000+ users; most entrants have almost no users`,
    "2 publishers have growing extensions, but the first came out 84 days ago, one already has 10,000+ users and most of the others have almost no users; the biggest new one has 20,000 users (+256 a day).",
    "2 个发布者的插件在涨，但最早的一个 84 天前就上线了，已有一个超过 10,000 用户，其余大多几乎没有用户；用户最多的新插件有 20,000 用户（每天 +256）。"],
];

test("the reasons for Build now and Watch read as one sentence, in English and Chinese", () => {
  for (const [raw, en, cn] of CASES) { expect(whyText(raw)).toBe(en); expect(zh(en)).toBe(cn); }
});

test("reasons of another shape stay as they are: a Skip, the first rules, a part nobody knows", () => {
  for (const r of ["spam pattern: 12 entrants, median users 2", "first entrant 3 days ago; leader 90 users, 30/day; weak signal", `${CASES[0][0]}; something new`, ""]) expect(whyText(r)).toBe(r);
});

test("only a call's text is rewritten, not an opening's", () => {
  expect(saidAlert({ day: "2026-12-28", kind: "WATCH", term: "a", text: CASES[1][0] }).text).toBe(CASES[1][1]);
  expect(saidAlert({ day: "2026-12-28", kind: "stale", term: "a", text: "X left the store" }).text).toBe("X left the store");
});

test("what happened to an opening's extension has Chinese, its name kept", () => {
  const said = (g: Partial<Gap>) => zh(gapText({ term: "a", id: "x", name: "Tab (Pro) Saver", users: 12000, ...g } as Gap));
  expect(said({ kind: "delisted" })).toBe("Tab (Pro) Saver（12,000 用户）已下架");
  expect(said({ kind: "stale", days: 535 })).toBe("Tab (Pro) Saver（12,000 用户）已 535 天没有更新");
  expect(said({ kind: "low_rating", rating: 3.2, ratings: 125 })).toBe("Tab (Pro) Saver（12,000 用户）评分 3.2，共 125 个评分");
});
