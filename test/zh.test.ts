import { expect, test } from "bun:test";
import { zh } from "../web/shell/zh";

test("a known phrase, whatever the spacing around it", () => {
  expect(zh("  Track record\n")).toBe("战绩");
});

test("lines with numbers in them", () => {
  expect(zh("+400 users a day")).toBe("每天 +400 用户");
  expect(zh("24 of 47 terms")).toBe("24 / 47 个词");
  expect(zh("Scan of 2026-12-19 | Nichedawn")).toBe("2026-12-19 的扫描 | Nichedawn");
});

test("a status inside a longer line is translated too", () => {
  expect(zh("Was Heating yesterday")).toBe("昨天是升温");
  expect(zh("Heating, score 60, 20 d, +400/day, 1 entrant")).toBe("升温，分数 60，20 天，每天 +400，1 个插件");
});

test("the scan's reasons are translated part by part", () => {
  expect(zh("first entrant 8 days ago; leader 53 users, 7/day; no follower yet")).toBe("首个插件 8 天前出现；领头者 53 用户，每天 7；还没有跟进者");
});

test("two known sentences in one line", () => {
  expect(zh("First appeared 20 days ago. 1 extension so far; the biggest has 8,000 users and gains about 400 a day. Past the early window: later copies of a term usually stay small."))
    .toBe("20 天前首次出现。目前 1 个插件；最大的有 8,000 用户，每天约涨 400。已过早期窗口：后来的跟风者通常做不大。");
});

test("what is not known stays as it is: names, numbers, new English lines", () => {
  expect(zh("chatgpt dots")).toBeNull();
  expect(zh("1,244")).toBeNull();
  expect(zh("A line nobody has translated yet.")).toBeNull();
});

test("a translation is never itself translatable, so the page settles", () => {
  for (const s of ["Build now", "terms to build now", "Track record", "Starter kit (.zip)"]) expect(zh(zh(s)!) ?? zh(s)).toBe(zh(s)!);
});

test("the palette's words", () => {
  expect(zh("Go to a page, a term or an extension")).toBe("跳到页面、关键词或插件");
  expect(zh("Check the idea")).toBe("查这个想法");
  expect(zh("Actions")).toBe("操作");
});

test("the replay and the store-wide publishers", () => {
  expect(zh("launches 2–4 days after the first in the past year have 1,000 users today")).toBe("过去一年里在首个插件之后 2–4 天上线的插件，今天有 1,000 用户");
  expect(zh("12 extensions in the store, 3 launched in the last 30 days.")).toBe("店内 12 个插件，3 个在最近 30 天内上线。");
  expect(zh('From 2,045 waves of the past year in the <a href="/replay">Replay</a>, with today’s user counts. Extensions younger than 30 days are left out.'))
    .toBe('来自<a href="/replay">回放</a>里过去一年的 2,045 个波次，用的是今天的用户数。上线不到 30 天的插件不计入。');
  expect(zh("Replay")).toBe("回放");
  expect(zh("median 14 users")).toBe("中位数 14 用户");
  expect(zh("0.3% at 10,000+")).toBe("0.3% 达到 10,000+");
  expect(zh('The term finder rerun weekly from <span class="mono">2025-12-20</span> to <span class="mono">2026-11-14</span> with today’s users, not the <a href="/record">Track record</a>'))
    .toBe('把找词放回 <span class="mono">2025-12-20</span> 到 <span class="mono">2026-11-14</span> 每周重跑，用的是今天的用户数，不是<a href="/record">战绩</a>');
});

test("lines about a sponsorship, with their days", () => {
  expect(zh("Free from 11 January 2027")).toBe("2027 年 1 月 11 日起可用");
  expect(zh("30 days, until 9 February")).toBe("共 30 天，到 2 月 9 日");
  expect(zh("is up, 17 days to go")).toBe("展示中，还有 17 天");
  expect(zh("2 sponsors are waiting for you")).toBe("有 2 个赞助在等你");
});

test("the footer's words", () => {
  expect(zh("Corrections and removal")).toBe("更正和移除");
  expect(zh("Not affiliated with Google or the Chrome Web Store")).toBe("与 Google 和 Chrome 应用商店没有关联");
  expect(zh("MIT License")).toBe("MIT 许可证");
  expect(zh("Project")).toBe("项目");
});

test("the agent page's words", () => {
  expect(zh("Set up with one paste")).toBe("粘贴一次就装好");
  expect(zh("Add to ~/.cursor/mcp.json, next to any servers already there")).toBe("加到 ~/.cursor/mcp.json，保留里面已有的服务器");
});

test("a choice with its count keeps the count", () => {
  expect(zh("Bulk launches (61)")).toBe("批量上架 (61)");
  expect(zh("Nothing known here (3)")).toBeNull();
});

test("the extension page's new lines", () => {
  expect(zh("in the store, top 3%")).toBe("在全店，前 3%");
  expect(zh("in its category, of 4,321")).toBe("在所属类别的 4,321 个中");
  expect(zh(" 12,300 users in all, the first launched on 2026-10-01")).toBe("共 12,300 用户，第一个在 2026-10-01 上线");
  expect(zh("New entrant, #2")).toBe("新插件，第 2");
  expect(zh(" 32M users in all, the first launched on 2014-06-23")).toBe("共 32M 用户，第一个在 2014-06-23 上线");
  expect(zh("Spotted as new")).toBe("被发现为新插件");
});

test("the week page's lines", () => {
  expect(zh("1,018 new extensions")).toBe("新插件 1,018");
  expect(zh("143 left the store")).toBe("下架 143");
});

test("the home page's lines", () => {
  expect(zh("Today in the store")).toBe("今天的商店");
  expect(zh("Rated 2.8 from 1,242")).toBe("评分 2.8，1,242 条评价");
  expect(zh("No update for 821 days")).toBe("821 天没更新");
  expect(zh("The latest scan by early score, 424 checked")).toBe("最近一次扫描，按早期分排序，共查了 424 个");
  expect(zh("Called Build now or Watch in the last 7 scans")).toBe("最近 7 次扫描判为“现在做”或“观察”的词");
  expect(zh("Share of 90-day launches at 1,000+ users, 0.5% store-wide")).toBe("90 天新插件过 1,000 用户的比例，全店 0.5%");
});

test("logging in and the account page", () => {
  expect(zh("Continue with Google")).toBe("用 Google 继续");
  expect(zh("Send again in 42 s")).toBe("42 秒后可重新发送");
  expect(zh("Used 3 minutes ago")).toBe("3 分钟前用过");
  expect(zh("Used on 2026-12-01")).toBe("2026-12-01用过");
  expect(zh("Chrome on Mac")).toBe("Mac 上的 Chrome");
  expect(zh("You have 10 tokens already. Revoke one first.")).toBe("已有 10 个令牌，请先撤销一个。");
});

test("the requests of publishers", () => {
  expect(zh("Asks for removal, sent on 2026-12-20")).toBe("申请移除，2026-12-20 提交");
  expect(zh("Removed 5 hours ago")).toBe("5 小时前已移除");
  expect(zh("1 request is waiting")).toBe("1 个申请待处理");
});
