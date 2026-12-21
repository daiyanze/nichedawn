/**
 * The Method page: where the numbers come from and how a term is read, in words for a visitor.
 * Every threshold shown is taken from src/config.ts and src/score.ts, so the page cannot drift from the rules.
 * Both languages are written here (the text is long and full of numbers), so the phrase table is not used.
 * No DOM in this file, so the test can read it; web/pages/method.ts draws it.
 */
import { JUDGE as J, REFRESH, SCAN, USER_AGENT } from "../../src/config";
import { NEW_DAYS } from "../../src/score";

const ISSUES = "https://github.com/daiyanze/nichedawn/issues/new";
const n = (v: number) => v.toLocaleString("en-US");
const table = (head: string[], rows: string[][]) =>
  `<div class="card scroll"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

/** The sections as [id, title, html]. No DOM, so the test can read them. */
export function methodSections(l: "en" | "zh"): [string, string, string][] {
  if (l === "zh") return [
    ["source", "数据从哪来", `<p>每天读一次 Chrome 应用商店公开的站点地图，得到全店插件的 id 和名称开头；和前一天比，找出新上架和下架的插件。新上架的插件逐个读它的公开详情页：名称、用户数、评分、类别、上架日期。</p>
<p>请求用自己的标识 <code>${USER_AGENT}</code>，同时最多 ${SCAN.connections} 个连接，被要求等待时就等待。不登录，不读任何需要账号才能看的内容。</p>`],
    ["terms", "什么是“词”", `<p>新上架插件的名称里反复出现、而老插件名称里很少出现的词组，就是一个候选词。每个词再去全店名称里找出含这个词的插件（每词最多读 ${SCAN.matchCap} 个，新的优先），这些插件就是这个词的证据。</p>
<p>运行扫描的人还可以接入第二个数据来源给某个词补充插件；用了补充数据的日期会在扫描记录里标出。</p>`],
    ["verdict", "判定：现在做、观察、跳过", `<p>规则按下面的顺序检查，第一条命中的就是结果。</p>` + table(["检查", "结果"], [
      ["属于受限类别（下载器、DRM、VPN/广告拦截、社交平台批量抓取）", "跳过"],
      [`已有相关插件超过 ${n(J.takenUsers)} 用户`, "跳过：已被占"],
      [`${J.spamMinEntrants} 个以上新插件、用户数中位数不到 ${J.spamMedianUsers}`, "跳过：疑似刷量"],
      [`${J.crowdedEntrants} 个以上新插件、领头者超过 ${n(J.crowdedLeader)} 用户`, "跳过：拥挤"],
      [`首个插件出现超过 ${J.lateDays} 天，或超过 ${J.freshDays} 天且领头者已过 ${n(J.lateLeader)} 用户`, "跳过：太晚"],
      [`超过 ${J.freshDays} 天后跟进者每天涨不到 ${J.followerPace} 用户`, "跳过：窗口已关"],
      [`首个插件出现不超过 ${J.freshDays} 天，且领头者每天涨 ${J.leaderPace}+ 或新插件合计 ${J.minSignalUsers}+ 用户`, "<b>现在做</b>"],
      ["分数 30 以上", "<b>观察</b>"],
    ]) + `<p>需要硬件才能测试的词最高只给“观察”。</p>`],
    ["status", "状态", `<p>每个词不管判定如何都有一个状态，说明这个词现在处在哪个阶段。</p>` + table(["状态", "含义"], [
      ["New", `首个插件出现不超过 ${NEW_DAYS} 天`], ["Heating", `领头者每天涨 ${J.followerPace}+ 用户`], ["Crowded", `新插件已有 ${J.crowdedEntrants} 个以上`],
      ["Taken", `已有相关插件超过 ${n(J.takenUsers)} 用户`], ["Suspected spam", "新插件很多、几乎没有用户"], ["Dormant", "没有新插件，或没有任何增长"],
    ])],
    ["score", "早期分（0–100）", `<p>三项相加，每个词都算，被跳过的词也有分数，所以可以排序和比较。</p>` + table(["组成", "分值", "怎么算"], [
      ["多早", "0–40", `首个插件刚出现时 40，到第 ${J.lateDays} 天降到 0`],
      ["领头者增速", "0–40", `领头者每天涨 ${J.leaderPace} 用户及以上得 40，按比例递减`],
      ["跟进空间", "0 或 20", `还没有跟进者，或最好的跟进者每天涨 ${J.followerPace}+ 用户`],
    ]) + `<p>分数高说明“早、而且有人在装”，不代表一定能做成。实际结果见战绩页。</p>`],
    ["tags", "标签", `<p>标签是事实，不是评价：受限类别、需要设备才能测试、只有一个发布者、还没有跟进者、跟进者在涨、跟进者不涨。</p>`],
    ["limits", "看不到的和不准的", `<ul><li>商店显示的用户数是取整的（1,000、2,000、10,000 这样），小插件的增速因此偏粗。</li>
<li>刚上架的插件通常还没有用户数，要过几天才显示。</li>
<li>词是按插件名称匹配的。只在描述里提到这个词的插件找不到，所以可能漏掉已有的大插件。</li>
<li>全店约四十万个插件不是每天都读：上架 ${REFRESH.tiers[0][0]} 天内的每天重读，${REFRESH.tiers[1][0]} 天内的大约每 ${REFRESH.tiers[1][1]} 天一次，其余大约每 ${REFRESH.cycleDays} 天一次，每天最多 ${n(REFRESH.max)} 页。数字旁边的日期就是那次读取的日期。</li>
<li>阈值来自 2026 年底在商店里观察到的几波新词，样本不多，会随战绩调整。</li></ul>`],
    ["removal", "更正和移除", `<p>这里的内容都来自商店的公开页面。如果你是某个插件的发布者，想更正或移除它在本站的条目，请在项目的 <a href="${ISSUES}">GitHub 仓库提交 issue</a>，写明插件的商店链接。</p>
<p>Nichedawn 是独立项目，与 Google 和 Chrome 应用商店没有关联。数字是在所示日期从公开页面读到的，可能已经变化；这里的判定只供参考，不构成任何建议。</p>`],
  ];
  return [
    ["source", "Where the data comes from", `<p>Once a day the scan reads the Chrome Web Store's public sitemap, which lists every extension's id and the start of its name. Compared with the day before, that gives the extensions that are new and the ones that left. Each new extension's public detail page is then read: name, users, rating, category, launch date.</p>
<p>Requests carry the scan's own name, <code>${USER_AGENT}</code>, run at most ${SCAN.connections} at a time, and wait when the store asks them to. Nothing is read that needs an account.</p>`],
    ["terms", "What a term is", `<p>A phrase that keeps turning up in the names of new extensions, and rarely in the names of older ones, becomes a candidate term. For each term the scan finds the extensions across the store whose name has it (at most ${SCAN.matchCap} are read per term, newest first). Those extensions are the evidence for the term.</p>
<p>Whoever runs the scan can connect a second source that adds extensions to a term. Days that used it are marked in the scan log.</p>`],
    ["verdict", "The call: build now, watch or skip", `<p>The checks run in this order; the first one that applies decides.</p>` + table(["Check", "Result"], [
      ["A restricted category (downloaders, DRM, VPN and ad blocking, bulk social scraping)", "Skip"],
      [`A relevant extension already has ${n(J.takenUsers)}+ users`, "Skip: taken"],
      [`${J.spamMinEntrants} or more new entrants with a median under ${J.spamMedianUsers} users`, "Skip: suspected spam"],
      [`${J.crowdedEntrants} or more new entrants and a leader over ${n(J.crowdedLeader)} users`, "Skip: crowded"],
      [`First entrant more than ${J.lateDays} days old, or more than ${J.freshDays} days old with a leader over ${n(J.lateLeader)} users`, "Skip: late"],
      [`After ${J.freshDays} days, followers gain under ${J.followerPace} users a day`, "Skip: the window is closed"],
      [`First entrant at most ${J.freshDays} days old, and the leader gains ${J.leaderPace}+ a day or the entrants have ${J.minSignalUsers}+ users together`, "<b>Build now</b>"],
      ["A score of 30 or more", "<b>Watch</b>"],
    ]) + `<p>A term that needs hardware to test is never more than Watch.</p>`],
    ["status", "Status", `<p>Every term has a status whatever the call: it says what stage the term is in.</p>` + table(["Status", "Meaning"], [
      ["New", `the first entrant is at most ${NEW_DAYS} days old`], ["Heating", `the leader gains ${J.followerPace}+ users a day`], ["Crowded", `${J.crowdedEntrants} or more new entrants already`],
      ["Taken", `a relevant extension has ${n(J.takenUsers)}+ users`], ["Suspected spam", "many new entrants, almost no users"], ["Dormant", "no new entrants, or nothing is growing"],
    ])],
    ["score", "Early score (0–100)", `<p>Three parts added up, for every term. Skipped terms have a score too, so any two terms can be compared.</p>` + table(["Part", "Points", "How"], [
      ["How early", "0–40", `40 when the first entrant has just appeared, falling to 0 at day ${J.lateDays}`],
      ["Leader growth", "0–40", `40 when the leader gains ${J.leaderPace}+ users a day, less in proportion below that`],
      ["Room for followers", "0 or 20", `nobody has followed yet, or the best follower gains ${J.followerPace}+ users a day`],
    ]) + `<p>A high score means early and people are installing. It does not promise an outcome: the Track record page shows what happened to earlier calls.</p>`],
    ["tags", "Tags", `<p>Tags state facts, not opinions: restricted category, needs a device to test, one publisher only, no follower yet, followers growing, followers stuck.</p>`],
    ["limits", "What this cannot see", `<ul><li>The store rounds user counts (1,000, 2,000, 10,000…), so growth of small extensions is coarse.</li>
<li>An extension that has just launched usually shows no user count for a few days.</li>
<li>Terms are matched on extension names. An extension that only mentions the term in its description is not found, so a big incumbent can be missed.</li>
<li>The roughly four hundred thousand extensions are not all read every day: ones launched in the last ${REFRESH.tiers[0][0]} days are read again every day, ones launched in the last ${REFRESH.tiers[1][0]} days about every ${REFRESH.tiers[1][1]} days, the rest about every ${REFRESH.cycleDays} days, at most ${n(REFRESH.max)} pages a day. The date next to a number is the day it was read.</li>
<li>The thresholds come from a handful of waves watched in the store in late 2026. They will be tuned against the track record.</li></ul>`],
    ["removal", "Corrections and removal", `<p>Everything here comes from public store pages. If you publish an extension and want its entry here corrected or removed, <a href="${ISSUES}">open an issue on the project's GitHub repository</a> with the extension's store link.</p>
<p>Nichedawn is an independent project and is not affiliated with Google or the Chrome Web Store. Numbers are what the public pages showed on the date given and may have changed since. The calls are for reference and are not advice.</p>`],
  ];
}

