/**
 * The yearly report as a page (/report/2026, Chinese at /report/zh/2026), written by the build from docs/report/<year>.json
 * (src/year.ts counts, `bun run year` writes the file). Every figure in the text comes from that file, so counting again changes the
 * page; the words around them were written for 2026, and test/year.test.ts checks what they claim.
 */
import { html, raw, type Raw } from "../lean/html";
import { BLOG_LANGS, jsonLd, page, TAG, type BlogLang, type Listed } from "./blog";
import { APP, YEARS_OPEN } from "./config";
import { tableOf } from "./recordpage";
import { weeklyPath } from "./report";
import { ORIGIN } from "./summary";
import { MANY, SIZES, WORD, type Launch, type Word, type Year } from "./year";

export const YEARLY = "/report";
export const yearPath = (lang: BlogLang, year: number) => `${YEARLY}${lang === "en" ? "" : `/${lang}`}/${year}`;

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const share = (k: number, of: number, digits = 1) => `${((100 * k) / of).toFixed(digits)}%`;
const long = (day: string, lang: BlogLang) => { const [y, m, d] = day.split("-").map(Number); return lang === "zh" ? `${y} 年 ${m} 月 ${d} 日` : new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); };
const monthName = (month: string, lang: BlogLang) => (lang === "zh" ? `${Number(month.slice(5))} 月` : new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }));

const GOOGLE = {
  surge: "https://groups.google.com/a/chromium.org/g/chromium-extensions/c/VJ6DcpEn51Y",
  limit: "https://developer.chrome.com/blog/cws-review-updates-2026",
  ai: "https://developer.chrome.com/blog/extensions-io-2026",
};
const DATA = "https://github.com/daiyanze/nichedawn/blob/main/docs/report";

/** What the text says about the year, worked out once for both languages. */
export function facts(y: Year) {
  const at = (month: number) => y.months.find((m) => m.month === `${y.year}-${String(month).padStart(2, "0")}`)!;
  const aiShare = (m: Launch) => m.ai / (m.told || 1), sum = (ms: Launch[], k: "ai" | "told") => ms.reduce((a, m) => a + m[k], 0);
  const mine = y.months.filter((m) => m.month.startsWith(String(y.year))), past = y.months.filter((m) => !m.month.startsWith(String(y.year)));
  const big = y.stale.filter((s) => s.from >= 10_000), add = (k: "n" | "one" | "two") => big.reduce((a, s) => a + s[k], 0);
  return {
    at, mine, past,
    aiShare,
    /** the share about AI from January to June */
    aiEarly: sum(mine.slice(0, 6), "ai") / sum(mine.slice(0, 6), "told"),
    aiNow: sum(mine, "ai") / sum(mine, "told"), aiPast: sum(past, "ai") / sum(past, "told"),
    popular: { n: add("n"), one: add("one"), two: add("two") },
    open: !y.last.endsWith("-12-31"),
  };
}

/** The reports a build shows: all of them on the staging site, on the real one only those that were opened. */
export const shownYears = (years: Year[], staging: boolean, open = YEARS_OPEN): Year[] => years.filter((y) => staging || open.includes(y.year));
/** The landing page's template without the links to reports that are not shown; every page takes its footer from there. */
export const withYears = (landing: string, shown: Year[]): string =>
  landing.replace(/<li><a href="\/report\/(\d{4})">[^<]*<\/a><\/li>/g, (li, year: string) => (shown.some((y) => y.year === Number(year)) ? li : ""));

// ---------------------------------------------------------------- charts

interface Bar { label: string; value: number; tip: string; quiet?: boolean; mark?: string; /** the mark stands over the lower columns to its right */ right?: boolean; tick?: string }
/** A round number at or above the biggest value, which divides by two. */
const roof = (v: number) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((t) => t >= v)!; };

/** Columns as plain HTML: read without a script, each with its figure on hover, and the same figures as a table below. */
function columns(o: { title: string; bars: Bar[]; tick: (v: number) => string; keys?: [string, boolean][]; table: string; cols: string[]; rows: string[][] }): Raw {
  const top = roof(Math.max(...o.bars.map((b) => b.value)));
  return html`<figure class="yr"><figcaption>${o.title}${o.keys && html`<span class="yrkeys">${o.keys.map(([k, quiet]) => html`<span${quiet && raw(' class="past"')}>${k}</span>`)}</span>`}</figcaption>
<div class="yrplot" aria-hidden="true"><div class="yrgrid"><span>${o.tick(top)}</span><span>${o.tick(top / 2)}</span><span>0</span></div>
<div class="yrcols">${o.bars.map((b) => html`<div class="yrcol${b.quiet && " past"}" style="--v:${((100 * b.value) / top).toFixed(2)}%"><i>${b.mark && html`<b${b.right && raw(' class="r"')}>${b.mark}</b>`}</i><span class="yrtip">${b.tip}</span><em>${b.tick ?? ""}</em></div>`)}</div></div>
<details><summary>${o.table}</summary>${tableOf(o.cols, o.rows, o.cols.map((_, i) => i).slice(1))}</details></figure>`;
}

// ---------------------------------------------------------------- the words

const a = (href: string, text: string) => html`<a href="${href}">${text}</a>`;
const TEXT = {
  en: {
    title: (y: Year) => `The ${y.year} Chrome extension report`,
    lede: (y: Year) => `${share(y.launched, y.listed, 0)} of the extensions in the Chrome Web Store were created in ${y.year}. Who made them, what they do, and how many people use them`,
    about: (y: Year) => `${n(y.launched)} of the ${n(y.listed)} extensions in the Chrome Web Store were created in ${y.year}. Launches by month, the share about AI, words that grew, and popular extensions nobody updates.`,
    asof: (y: Year) => `Counted on ${long(y.day, "en")}`,
    image: (y: Year) => `The ${y.year} Chrome extension report: columns of small tiles that grow from month to month, watched by three meerkats`,
    key: "Main findings", figures: "Show the figures", month: "Month", launches: "Launches",
    findings: (y: Year, f: ReturnType<typeof facts>) => [
      html`${a("#launches", "Launches")}: ${n(y.launched)} of the ${n(y.listed)} extensions in the store were created this year. November brought ${(f.at(11).launches / f.at(1).launches).toFixed(1)} times as many as January.`,
      html`${a("#publishers", "Publishers")}: ${share(y.single, y.publishers, 0)} of the ${n(y.publishers)} accounts that launched something launched one extension.`,
      html`${a("#ai", "AI")}: ${(100 * f.aiEarly).toFixed(1)}% of launches from January to June mentioned it. In November it was ${share(f.at(11).ai, f.at(11).told)}.`,
      html`${a("#users", "Users")}: ${share(y.reached[0], y.launched)} of this year's extensions show 1,000 users or more.`,
      html`${a("#updates", "Updates")}: ${share(f.popular.one, f.popular.n, 0)} of the older extensions with 10,000 users or more got no update all year.`,
    ],
    launchesH: "More than half the store is from this year",
    launchesT: (y: Year, f: ReturnType<typeof facts>) => [
      html`Of the extensions created in January, ${n(f.at(1).launches)} are still in the store. Of those created in November, ${n(f.at(11).launches)} are.${f.open && ` The count stops at ${long(y.last, "en")}, so the last column is short.`}`,
    ],
    launchesChart: "Extensions by the month they were created, still in the store",
    launchesAfter: (_: Year) => [
      html`January's extensions have had longer to be taken down, so the real rise is smaller than the chart shows. From the removals we saw in late December, we estimate that about a fifth of January's launches are gone. That would still leave November at more than twice January.`,
      html`Google saw the rise too. In April its extensions team ${a(GOOGLE.surge, "blamed longer review times")} on a surge of new submissions.`,
    ],
    pubH: "Bulk launches fell when Google limited accounts",
    pubT: (y: Year) => [
      html`${n(y.publishers)} publisher accounts launched something in ${y.year}. ${share(y.single, y.publishers, 0)} of them launched one extension, and ${share(y.fresh, y.publishers, 0)} have nothing older in the store.`,
      html`On 20 August Google ${a(GOOGLE.limit, "limited how many extensions an account can have")}: two by default, more on request, and everything already published stays. Within weeks, far fewer accounts were launching several a month.`,
    ],
    pubChart: `Share of launches by accounts that launched ${MANY} or more that month`, pubCols: ["Month", `Launches by accounts with ${MANY}+`, "Share"],
    pubAfter: (_: Year, f: ReturnType<typeof facts>) => [
      html`In July such accounts made ${share(f.at(7).many, f.at(7).known)} of launches, in September ${share(f.at(9).many, f.at(9).known)}. Launches as a whole dipped to ${n(f.at(9).launches)} in September and reached ${n(f.at(10).launches)} in October, more than in any month before.`,
      html`An account is not a person. Some people may have opened more accounts, and the store's pages don't show that.`,
    ],
    aiH: "AI's share of launches fell in the second half",
    aiT: (y: Year, f: ReturnType<typeof facts>) => [
      html`We counted an extension as an AI one when its name or one-line description mentions AI or a well-known AI product. That is ${(100 * f.aiNow).toFixed(1)}% of this year's launches and ${(100 * f.aiPast).toFixed(1)}% of last year's. From January to June it was ${(100 * f.aiEarly).toFixed(1)}%, and then it fell.`,
    ],
    aiChart: "Share of launches that mention AI", aiCols: ["Month", "Mention AI", "Share"],
    aiAfter: (_: Year, f: ReturnType<typeof facts>) => [
      html`The number of AI extensions kept growing, from ${n(f.at(1).ai)} in January to ${n(f.at(11).ai)} in November. Everything else grew faster.`,
      html`After its I/O conference in May, Google said that ${a(GOOGLE.ai, "17% of the extensions created in the past year use AI")}. We only see what a listing says, so an extension that uses AI without mentioning it is missing from our count.`,
    ],
    prodT: (y: Year) => { const [c, l] = [y.products.find((p) => p.word === "ChatGPT")!, y.products.find((p) => p.word === "Claude")!]; return html`ChatGPT is still the AI product named most often. But of every 1,000 new names it was in ${per(c, y)[0]} last year and ${per(c, y)[1]} this year, while Claude went from ${per(l, y)[0]} to ${per(l, y)[1]}.`; },
    prodCols: (y: Year) => ["Product in the name", `Launches ${y.year - 1}`, `Launches ${y.year}`, `Per 1,000 in ${y.year - 1}`, `Per 1,000 in ${y.year}`],
    wordsH: "What the new extensions do",
    wordsT: [
      html`The words that grew most are about ordinary work: getting data out of a page (Excel, CSV, capture), filling in forms, adding subtitles. “Local” is there too, which usually means that data stays on the user's computer.`,
    ],
    wordCols: (y: Year) => ["Word in the name", `Publishers ${y.year - 1}`, `Publishers ${y.year}`, `Share against ${y.year - 1}`], times: (v: number) => `${v.toFixed(1)}×`,
    fadedT: "These words lost ground. Most of them were in more names than last year, but the store grew faster than they did.",
    subjT: (y: Year) => html`Some subjects hardly existed before ${y.year}. The first one, exporting tables from web pages, went from ${n(y.subjects[0].before)} extensions to ${n(y.subjects[0].before + y.subjects[0].now)}. Two others, browser bridge and browser control, are often for letting an AI agent use the browser. About half of those mention AI.`,
    subjCols: (y: Year) => ["Phrase in the name", `Created before ${y.year}`, `Created in ${y.year}`],
    usersH: "Most of them have few users",
    usersT: (y: Year) => html`Even the ones from January to March, which have had almost nine months or more, have a median of ${n(y.quarters[0].median)} users. ${share(y.quarters[0].k[1], y.quarters[0].n)} of them show 1,000 or more.`,
    quarter: ["January to March", "April to June", "July to September", "October to December"], userCols: ["Created in", "Extensions", "Median users", "100 or more", "1,000 or more", "10,000 or more"],
    usersAfter: (y: Year) => html`Of all ${n(y.launched)}, ${n(y.reached[1])} show 10,000 users or more, ${n(y.reached[2])} show 100,000 and ${n(y.reached[3])} show a million. Several of the biggest belong to companies that already had millions of users elsewhere, so they are no guide to what a new product can expect.`,
    staleH: "More than a third of popular extensions got no update this year",
    staleT: (y: Year, f: ReturnType<typeof facts>) => html`The store has ${n(f.popular.n)} extensions from before ${y.year} with 10,000 users or more. ${n(f.popular.one)} of them (${share(f.popular.one, f.popular.n)}) were last updated before the year began, and ${n(f.popular.two)} were last updated in ${y.year - 2} or earlier.`,
    size: (from: number, to?: number) => (to ? `${n(from)} to ${n(to - 1)}` : `${n(from)} or more`),
    staleCols: (y: Year) => ["Users", `From before ${y.year}`, `No update in ${y.year}`, `None in ${y.year - 1} either`],
    staleAfter: (y: Year) => html`Together the ones with 10,000 users or more show ${n(y.staleUsers / 1e6)} million users, counting a person once for each extension they have. No update doesn't mean broken: a small tool can be finished. It can also be an opening, and ${a("/blog/popular-but-not-updated", "this post")} goes through how to tell.`,
    howH: "How we counted",
    how: (y: Year) => [
      html`We read the public pages of the Chrome Web Store. Most of the readings behind this report are from the days between 20 December and ${long(y.day, "en")}. Themes are left out.`,
      html`<strong>Only what is still there.</strong> Our daily scan began in December ${y.year}. An extension that was created and removed earlier in the year is not counted, and we can't say how many there were.`,
      html`<strong>“Launched” means created.</strong> The store shows the day an item was created. It can go public days or weeks later, so the latest weeks will still gain a few.`,
      html`<strong>Users are what the store shows,</strong> rounded down. A page that shows no number counts as zero. We have no user counts from earlier in the year, so this report doesn't say which extensions grew fastest.`,
      html`<strong>Names are today's names,</strong> and a publisher can change them. Words are counted in English spelling. A growing word needs at least ${WORD.grew} publishers this year, a fading one ${WORD.faded} last year. We left out words such as “for” and “free”.`,
      html`<strong>${n(y.bare)} listings without a category</strong> are left out. Nearly all date from before 2023.`,
    ],
    useH: "Quoting this report",
    use: (y: Year) => html`You're welcome to quote the figures and charts with a link to this page. The counts are also ${a(`${DATA}/${y.year}.json`, "a JSON file on GitHub")}. The report names no extension or publisher.`,
    more: html`For what is moving now, see the ${a(weeklyPath("en"), "weekly report")}, or ${a(`${APP}/check`, "check an idea")} of your own.`,
  },
  zh: {
    title: (y: Year) => `${y.year} Chrome 插件年度报告`,
    lede: (y: Year) => `Chrome 应用商店现有的插件里，${share(y.launched, y.listed, 0)} 是 ${y.year} 年创建的。谁做的，做什么用，有多少人在用`,
    about: (y: Year) => `Chrome 应用商店现有 ${n(y.listed)} 个插件，其中 ${n(y.launched)} 个是 ${y.year} 年创建的。每月上架数、AI 占比、变多的词，以及没人更新的热门插件。`,
    asof: (y: Year) => `统计于 ${long(y.day, "zh")}`,
    image: (y: Year) => `${y.year} Chrome 插件年度报告：小方块堆成的柱子逐月变高，三只狐獴在看`,
    key: "主要发现", figures: "查看数字", month: "月份", launches: "上架数",
    findings: (y: Year, f: ReturnType<typeof facts>) => [
      html`${a("#launches", "上架")}：商店现有 ${n(y.listed)} 个插件，${n(y.launched)} 个是今年创建的。11 月的数量是 1 月的 ${(f.at(11).launches / f.at(1).launches).toFixed(1)} 倍。`,
      html`${a("#publishers", "发布者")}：今年有 ${n(y.publishers)} 个账号上架过插件，其中 ${share(y.single, y.publishers, 0)} 只上架了一个。`,
      html`${a("#ai", "AI")}：1 到 6 月上架的插件里有 ${(100 * f.aiEarly).toFixed(1)}% 提到 AI，11 月降到 ${share(f.at(11).ai, f.at(11).told)}。`,
      html`${a("#users", "用户")}：今年的插件里，${share(y.reached[0], y.launched)} 有 1,000 以上用户。`,
      html`${a("#updates", "更新")}：往年上架、用户过万的插件里，${share(f.popular.one, f.popular.n, 0)} 今年一次都没更新。`,
    ],
    launchesH: "商店里一半以上是今年的插件",
    launchesT: (y: Year, f: ReturnType<typeof facts>) => [html`1 月创建的插件，现在还在商店里的有 ${n(f.at(1).launches)} 个。11 月创建的有 ${n(f.at(11).launches)} 个。${f.open && `统计到 12 月 ${Number(y.last.slice(8))} 日为止，所以最后一根柱子偏矮。`}`],
    launchesChart: "按创建月份统计、现在仍在商店的插件",
    launchesAfter: (_: Year) => [
      html`1 月的插件有更长时间被下架，所以实际涨幅比图上小。按我们在 12 月下旬看到的下架速度估算，1 月上架的大约有五分之一已经不在了。算上这些，11 月仍是 1 月的两倍以上。`,
      html`谷歌也注意到了。4 月，插件团队${a(GOOGLE.surge, "解释审核变慢的原因")}时，说的就是新提交的插件激增。`,
    ],
    pubH: "谷歌限制账号之后，批量上架少了",
    pubT: (y: Year) => [
      html`${y.year} 年有 ${n(y.publishers)} 个发布者账号上架过插件。${share(y.single, y.publishers, 0)} 只上架了一个，${share(y.fresh, y.publishers, 0)} 在商店里没有更早的插件。`,
      html`8 月 20 日，谷歌开始${a(GOOGLE.limit, "限制每个账号能有多少插件")}：默认两个，可以申请增加，已经发布的不受影响。几周之内，一个月上架好几个的账号就少了很多。`,
    ],
    pubChart: `当月上架 ${MANY} 个以上的账号占上架数的比例`, pubCols: ["月份", `这类账号的上架数`, "占比"],
    pubAfter: (_: Year, f: ReturnType<typeof facts>) => [
      html`7 月，这类账号占上架数的 ${share(f.at(7).many, f.at(7).known)}，9 月是 ${share(f.at(9).many, f.at(9).known)}。总上架数 9 月回落到 ${n(f.at(9).launches)} 个，10 月涨到 ${n(f.at(10).launches)} 个，超过之前任何一个月。`,
      html`一个账号不等于一个人。有些人可能多开了几个账号，商店页面上看不出来。`,
    ],
    aiH: "下半年 AI 的占比降了",
    aiT: (_: Year, f: ReturnType<typeof facts>) => [html`名字或一句话简介里提到 AI 或知名 AI 产品的，我们算作 AI 插件。今年上架的插件里有 ${(100 * f.aiNow).toFixed(1)}%，去年是 ${(100 * f.aiPast).toFixed(1)}%。今年 1 到 6 月是 ${(100 * f.aiEarly).toFixed(1)}%，之后降了下来。`],
    aiChart: "提到 AI 的插件占上架数的比例", aiCols: ["月份", "提到 AI 的", "占比"],
    aiAfter: (_: Year, f: ReturnType<typeof facts>) => [
      html`AI 插件的数量一直在涨，从 1 月的 ${n(f.at(1).ai)} 个到 11 月的 ${n(f.at(11).ai)} 个，只是其他插件涨得更快。`,
      html`谷歌在 5 月的 I/O 大会之后说，${a(GOOGLE.ai, "过去一年创建的插件有 17% 用了 AI")}。我们只能看到商店页面上写了什么，用了 AI 但没写的不在我们的数字里。`,
    ],
    prodT: (y: Year) => { const [c, l] = [y.products.find((p) => p.word === "ChatGPT")!, y.products.find((p) => p.word === "Claude")!]; return html`名字里提到最多的 AI 产品仍是 ChatGPT。不过每 1,000 个新名字里，它去年出现 ${per(c, y)[0]} 次，今年 ${per(c, y)[1]} 次；Claude 从 ${per(l, y)[0]} 次涨到 ${per(l, y)[1]} 次。`; },
    prodCols: (y: Year) => ["名字里的产品", `${y.year - 1} 年上架`, `${y.year} 年上架`, `${y.year - 1} 年每千个`, `${y.year} 年每千个`],
    wordsH: "新插件在做什么",
    wordsT: [html`变多的词大多和日常工作有关：把网页里的数据取出来（Excel、CSV、capture），自动填表，加字幕。“Local”（本地）也在里面，通常是说数据留在用户自己的电脑上。`],
    wordCols: (y: Year) => ["名字里的词", `${y.year - 1} 年发布者`, `${y.year} 年发布者`, `占比是 ${y.year - 1} 年的`], times: (v: number) => `${v.toFixed(1)} 倍`,
    fadedT: "下面这些词的占比降了。它们大多比去年出现得更多，但商店整体涨得更快。",
    subjT: (y: Year) => html`有些主题在 ${y.year} 年以前几乎没有。第一个是导出网页表格，从 ${n(y.subjects[0].before)} 个插件变成 ${n(y.subjects[0].before + y.subjects[0].now)} 个。browser bridge 和 browser control 常用来让 AI agent 操作浏览器，其中约一半提到了 AI。`,
    subjCols: (y: Year) => ["名字里的短语", `${y.year} 年以前创建`, `${y.year} 年创建`],
    usersH: "大多数没什么用户",
    usersT: (y: Year) => html`就算是 1 到 3 月创建的，至今将近九个月或更久，用户数中位数也只有 ${n(y.quarters[0].median)} 个，${share(y.quarters[0].k[1], y.quarters[0].n)} 有 1,000 以上用户。`,
    quarter: ["1 到 3 月", "4 到 6 月", "7 到 9 月", "10 到 12 月"], userCols: ["创建时间", "插件数", "用户数中位数", "100 以上", "1,000 以上", "10,000 以上"],
    usersAfter: (y: Year) => html`全部 ${n(y.launched)} 个里，${n(y.reached[1])} 个有 10,000 以上用户，${n(y.reached[2])} 个有 100,000 以上，${n(y.reached[3])} 个有一百万以上。最大的几个里，有些来自本来就有几百万用户的公司，新产品不能拿它们作参照。`,
    staleH: "三分之一以上的热门插件今年没更新",
    staleT: (y: Year, f: ReturnType<typeof facts>) => html`${y.year} 年以前创建、现在有 10,000 以上用户的插件有 ${n(f.popular.n)} 个。其中 ${n(f.popular.one)} 个（${share(f.popular.one, f.popular.n)}）今年没更新过，${n(f.popular.two)} 个连去年也没有。`,
    size: (from: number, to?: number) => (to ? `${n(from)} 到 ${n(to - 1)}` : `${n(from)} 以上`),
    staleCols: (y: Year) => ["用户数", `${y.year} 年以前创建`, `${y.year} 年没更新`, `${y.year - 1} 年也没更新`],
    staleAfter: (y: Year) => html`其中 10,000 用户以上的，显示的用户数加起来有 ${(y.staleUsers / 1e8).toFixed(1)} 亿，一个人装了几个就算几次。没更新不等于坏了，小工具可能早就做完了。它也可能是个机会，怎么分辨写在${a("/blog/zh/popular-but-not-updated", "这篇文章")}里。`,
    howH: "怎么统计的",
    how: (y: Year) => [
      html`我们读的是 Chrome 应用商店的公开页面，这份报告用到的读数大多来自 12 月 20 日到 ${long(y.day, "zh")}。主题不算在内。`,
      html`<strong>只算现在还在的。</strong>我们从 ${y.year} 年 12 月才开始每日扫描。年内创建、后来又下架的插件没有算进来，也说不出有多少。`,
      html`<strong>“上架”按创建日期算。</strong>商店写的是条目的创建日期，公开可能晚几天到几周，所以最近几周的数字以后还会多一点。`,
      html`<strong>用户数是商店显示的，</strong>往下取整，页面没写的按零算。我们没有年内更早的用户数，所以这份报告不讲哪些插件涨得最快。`,
      html`<strong>名字是现在的名字，</strong>发布者可能改过。词按英文拼写统计。变多的词，今年至少有 ${WORD.grew} 个发布者用过；变少的词，去年至少 ${WORD.faded} 个。“for”“free”这类词不算。`,
      html`<strong>${n(y.bare)} 个没有类别的条目</strong>没有算，它们几乎都是 2023 年以前的。`,
    ],
    useH: "引用这份报告",
    use: (y: Year) => html`欢迎引用这里的数字和图表，请附上本页链接。全部统计结果也放在 ${a(`${DATA}/${y.year}.json`, "GitHub 上的 JSON 文件")}里。报告不点名任何插件或发布者。`,
    more: html`想看最近的变化，可以读${a(weeklyPath("zh"), "每周报告")}，也可以${a(`${APP}/check`, "查一个你自己的想法")}。`,
  },
};

/** How many of 1,000 launches had the word, last year and this year. */
const per = (w: Word, y: Year) => [(1000 * w.before) / y.before, (1000 * w.now) / y.launched].map((v) => v.toFixed(1));
const ps = (list: Raw[]) => list.map((t) => html`<p>${t}</p>
`);

function yearHtml(tpl: string, landing: string, y: Year, lang: BlogLang): string {
  const w = TEXT[lang], f = facts(y), path = yearPath(lang, y.year), title = w.title(y);
  const label = (m: Launch) => (lang === "zh" ? `${m.month.slice(0, 4)} 年 ${monthName(m.month, lang)}` : `${monthName(m.month, lang)} ${m.month.slice(0, 4)}`);
  const mine = (m: Launch) => m.month.startsWith(String(y.year)), short = (m: Launch) => (lang === "zh" ? `${Number(m.month.slice(5))}月` : monthName(m.month, lang).slice(0, 3));
  const quarterly = (m: Launch) => ((Number(m.month.slice(5)) - 1) % 3 ? "" : short(m)), keys: [string, boolean][] = [[String(y.year - 1), true], [String(y.year), false]];
  const pct = (v: number) => `${Math.round(100 * v)}%`, peak = f.mine.reduce((p, m) => (m.launches > p.launches ? m : p));
  const words = (list: Word[]) => tableOf(w.wordCols(y), list.map((x) => [html`<span translate="no">${x.word}</span>`, n(x.before), n(x.now), w.times(x.now / y.launched / (x.before / y.before))]), [1, 2, 3]);
  const org = { "@type": "Organization", name: "Nichedawn", url: `${ORIGIN}/` };
  return page(tpl, landing, {
    lang, path, title: `${title} | Nichedawn`, description: w.about(y), alternates: { en: yearPath("en", y.year), zh: yearPath("zh", y.year) },
    image: { path: `/icons/share-${y.year}${lang === "zh" ? "-zh" : ""}.png`, alt: w.image(y) },
    head: html`<meta property="og:type" content="article">
<meta property="article:published_time" content="${y.day}">
${jsonLd({ "@context": "https://schema.org", "@type": "Report", headline: title, name: title, description: w.about(y), inLanguage: TAG[lang], datePublished: y.day, dateModified: y.day, mainEntityOfPage: ORIGIN + path, author: org, publisher: org })}`,
    main: html`<article class="bgpost year">
<header class="bghead"><h1>${title}</h1><p>${w.lede(y)}</p>
<p class="bgfacts"><time datetime="${y.day}">${w.asof(y)}</time></p></header>
<div class="md">
<h2>${w.key}</h2>
<ul>${w.findings(y, f).map((t) => html`<li>${t}</li>`)}</ul>
<h2 id="launches">${w.launchesH}</h2>
${ps(w.launchesT(y, f))}${columns({
  title: w.launchesChart, keys, tick: n, table: w.figures, cols: [w.month, w.launches], rows: y.months.map((m) => [label(m), n(m.launches)]),
  bars: y.months.map((m) => ({ label: m.month, value: m.launches, tip: `${label(m)}  ${n(m.launches)}`, quiet: !mine(m), mark: m === peak || m === f.at(1) ? n(m.launches) : "", tick: quarterly(m) })),
})}
${ps(w.launchesAfter(y))}<h2 id="publishers">${w.pubH}</h2>
${ps(w.pubT(y))}${columns({
  title: w.pubChart, tick: pct, table: w.figures, cols: w.pubCols, rows: f.mine.map((m) => [label(m), n(m.many), share(m.many, m.known || 1)]),
  bars: f.mine.map((m) => ({ label: m.month, value: m.many / (m.known || 1), tip: `${label(m)}  ${share(m.many, m.known || 1)}`, mark: m === f.at(7) || m === f.at(9) ? share(m.many, m.known) : "", right: m === f.at(9), tick: short(m) })),
})}
${ps(w.pubAfter(y, f))}<h2 id="ai">${w.aiH}</h2>
${ps(w.aiT(y, f))}${columns({
  title: w.aiChart, keys, tick: pct, table: w.figures, cols: w.aiCols, rows: y.months.map((m) => [label(m), n(m.ai), share(m.ai, m.told || 1)]),
  bars: y.months.map((m) => ({ label: m.month, value: f.aiShare(m), tip: `${label(m)}  ${share(m.ai, m.told || 1)}`, quiet: !mine(m), mark: m === f.at(6) || m === f.at(11) ? share(m.ai, m.told) : "", tick: quarterly(m) })),
})}
${ps(w.aiAfter(y, f))}<p>${w.prodT(y)}</p>
${tableOf(w.prodCols(y), y.products.map((p) => [html`<span translate="no">${p.word}</span>`, n(p.before), n(p.now), ...per(p, y)]), [1, 2, 3, 4])}
<h2 id="words">${w.wordsH}</h2>
${ps(w.wordsT)}${words(y.grew)}
<p>${w.fadedT}</p>
${words(y.faded)}
<p>${w.subjT(y)}</p>
${tableOf(w.subjCols(y), y.subjects.map((s) => [html`<span translate="no">${s.word}</span>`, n(s.before), n(s.now)]), [1, 2])}
<h2 id="users">${w.usersH}</h2>
<p>${w.usersT(y)}</p>
${tableOf(w.userCols, y.quarters.filter((q) => q.n).map((q) => [w.quarter[q.q - 1], n(q.n), n(q.median), ...q.k.map((k) => share(k, q.n))]), [1, 2, 3, 4, 5])}
<p>${w.usersAfter(y)}</p>
<h2 id="updates">${w.staleH}</h2>
<p>${w.staleT(y, f)}</p>
${tableOf(w.staleCols(y), y.stale.map((s, i) => [w.size(s.from, SIZES[i + 1]), n(s.n), share(s.one, s.n, 0), share(s.two, s.n, 0)]), [1, 2, 3])}
<p>${w.staleAfter(y)}</p>
<h2 id="method">${w.howH}</h2>
<ul>${w.how(y).map((t) => html`<li>${t}</li>`)}</ul>
<h2 id="quote">${w.useH}</h2>
<p>${w.use(y)}</p>
<p>${w.more}</p>
</div>
</article>`,
  });
}

/** What the build writes, by its place under public/report/. */
export const yearFiles = (tpl: string, landing: string, years: Year[]): Record<string, string> =>
  Object.fromEntries(years.flatMap((y) => BLOG_LANGS.map((l) => [`${l}/${y.year}.txt`, yearHtml(tpl, landing, y, l)])));

/** The reports as the blog lists them. */
export const yearListed = (years: Year[]): Record<BlogLang, Listed[]> =>
  Object.fromEntries(BLOG_LANGS.map((l) => [l, years.map((y) => ({ day: y.day, path: yearPath(l, y.year), title: TEXT[l].title(y), description: TEXT[l].lede(y) }))])) as Record<BlogLang, Listed[]>;

/** Their addresses for the sitemap. */
export const yearUrls = (years: Year[]): { path: string; day?: string }[] => years.flatMap((y) => BLOG_LANGS.map((l) => ({ path: yearPath(l, y.year), day: y.day })));

/** The file under public/ that answers an address, or null when it is no report's. */
export function yearFile(pathname: string): string | null {
  const m = pathname.match(/^\/report(?:\/(zh))?\/(\d{4})$/);
  return m && `${YEARLY}/${m[1] ?? "en"}/${m[2]}.txt`;
}
