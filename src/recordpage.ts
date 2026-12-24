/**
 * The track record as a plain page (/record, and /record/zh in Chinese), written by the build after each scan from the same
 * data as the app's page (web/pages/record.tsx): what became of the keywords the scan flagged, and what launching late costs. It is
 * open to everyone and to search engines whatever /app/admin/limits says about the app's page. It gives the counts as they are,
 * also while they are few, and no rate until something was measured.
 */
import { html, raw, type Raw } from "../lean/html";
import { BLOG_LANGS, page, time, type BlogLang } from "./blog";
import { RECORD as R } from "./config";
import { manualPath } from "./manual";
import type { Checkpoint, Payoff, PayoffBand, TrackRecord } from "./record";
import { termPath } from "./summary";

export const RECORD_PAGE = "/record";
export const recordPath = (lang: BlogLang) => RECORD_PAGE + (lang === "en" ? "" : `/${lang}`);
/** Rows of the list of flagged keywords; the rest are in the app. */
const ROWS = 200;

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const pct = (k: number, of: number) => `${((100 * k) / of).toFixed(1)}%`;
const s = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;
const plus = (day: string, d: number) => new Date(Date.parse(day) + d * 864e5).toISOString().slice(0, 10);
export const CALLS = { en: { GO: "Build now", WATCH: "Watch", SKIP: "Skip" }, zh: { GO: "现在做", WATCH: "观察", SKIP: "跳过" } };

const TEXT = {
  en: {
    title: "Track record: how the calls on new Chrome extension keywords turned out", h1: "Track record",
    lede: "What became of every keyword the daily scan called Build now or Watch, and what launching late costs. Nothing on this page is picked by hand",
    updated: "Scan of", none: "No keyword has been called Build now or Watch yet.",
    flagged: (r: TrackRecord) => `Since ${r.from} the daily scan has called ${s(r.flagged, "keyword")} worth a look. Every other keyword was called Skip.`,
    rules: "By version of the rules", rulesText: "The rules changed in December 2026. Version 1 skipped every keyword more than 14 days old. Version 2 asks whether people install the new extensions. Earlier calls stay as they were published, and each version is counted on its own. A keyword flagged by both is listed under both.",
    rule: (v: number) => `Version ${v}`, ruleCols: ["Rules", "First flag", "Build now", "Watch"],
    few: "That is too few to say how often the calls are right. The count grows with every scan.",
    after: `After ${R.checkpoints.join(", ")} days`,
    afterText: `A flagged keyword is read again ${R.checkpoints.join(", ")} days later, whether it grew or not. The number is the users of its biggest new extension.`,
    wait: (day: string) => `No reading is in yet. The first one is due on ${day}.`,
    cols: ["Rules", "Call", "After", "Read again", "Biggest at 1,000+", "Biggest at 10,000+", "Median users"], days: (d: number) => `${d} days`, of: (a: number, b: number) => `${n(a)} of ${n(b)}`,
    late: "What launching late costs",
    lateText: (p: Payoff, a: PayoffBand, z: PayoffBand) => `Of ${n(a.n)} launches ${a.from}–${a.to} days after the first extension with the same keyword, ${n(a.k1)} (${pct(a.k1, a.n)}) reached 1,000 users. Of ${n(z.n)} that came ${z.from} or more days later, ${n(z.k1)} (${pct(z.k1, z.n)}) did.`,
    from: (p: Payoff) => (p.from ? `Counted over ${s(p.waves, "keyword")} of the past year with the store as it was on ${p.day}. Extensions that left the store are missing, so the shares look better than they were. Ones younger than 30 days are left out, and one that uses two keywords counts for both.`
      : `Counted over ${s(p.waves, "keyword")} in the scan of ${p.day}. Extensions younger than a week are left out.`),
    lateCols: ["Launched after the first one", "Launches", "Reached 1,000 users", "Share", "Median users"], band: (b: PayoffBand) => (b.to === null ? `${b.from} days or more` : `${b.from}–${b.to} days`),
    every: "Every flagged keyword", everyCols: ["Flagged on", "Rules", "Call", "Keyword", "Users then", "Users now"],
    more: (k: number) => `The ${n(k)} older ones are in the app.`,
    how: "How to read this", howText: (m: string) => raw(`The rules behind a call are in the <a href="${m}/verdict">User Manual</a>, and what the data cannot show is listed under <a href="${m}/limits">What this cannot see</a>.`),
    app: "Open the track record in the app",
  },
  zh: {
    title: "战绩：对 Chrome 插件新关键词的判定后来怎么样", h1: "战绩",
    lede: "每日扫描判为“现在做”或“观察”的每个关键词后来怎么样了，以及晚上架的代价。这一页没有任何人工挑选",
    updated: "扫描日期", none: "还没有关键词被判为“现在做”或“观察”。",
    flagged: (r: TrackRecord) => `从 ${r.from} 起，每日扫描判出 ${n(r.flagged)} 个值得看的关键词。其余关键词都判为“跳过”。`,
    rules: "按规则版本统计", rulesText: "规则在 2026 年 12 月改过一次。第 1 版把首个插件上架超过 14 天的词都判为“跳过”，第 2 版看新插件有没有人在装。以前的判定保持公布时的样子，两个版本分开统计。两个版本都判出的词，各列一次。",
    rule: (v: number) => `第 ${v} 版`, ruleCols: ["规则", "首次判出", "现在做", "观察"],
    few: "数量还太少，说明不了判定有多准。每次扫描后都会更新。",
    after: `${R.checkpoints.join("、")} 天后`,
    afterText: `判出的关键词不管涨没涨，都会在 ${R.checkpoints.join("、")} 天后再读一次。数字是它最大的新插件的用户数。`,
    wait: (day: string) => `还没有复查结果，第一次在 ${day}。`,
    cols: ["规则", "判定", "多久后", "已复查", "最大的到 1,000+", "最大的到 10,000+", "用户数中位数"], days: (d: number) => `${d} 天`, of: (a: number, b: number) => `${n(b)} 个里 ${n(a)} 个`,
    late: "晚上架的代价",
    lateText: (p: Payoff, a: PayoffBand, z: PayoffBand) => `在同一个关键词的首个插件之后 ${a.from}–${a.to} 天内上架的 ${n(a.n)} 个插件里，${n(a.k1)} 个（${pct(a.k1, a.n)}）达到 1,000 用户。晚 ${z.from} 天以上的 ${n(z.n)} 个里，有 ${n(z.k1)} 个（${pct(z.k1, z.n)}）。`,
    from: (p: Payoff) => (p.from ? `统计了过去一年的 ${n(p.waves)} 个关键词，用的是 ${p.day} 的商店数据。已下架的插件不在里面，所以比例比实际好看。上架不到 30 天的不算，用了两个关键词的插件各算一次。`
      : `统计了 ${p.day} 这次扫描里的 ${n(p.waves)} 个关键词。上架不到一周的不算。`),
    lateCols: ["比首个插件晚", "插件数", "达到 1,000 用户", "比例", "用户数中位数"], band: (b: PayoffBand) => (b.to === null ? `${b.from} 天以上` : `${b.from}–${b.to} 天`),
    every: "全部判出的关键词", everyCols: ["判出日期", "规则", "判定", "关键词", "当时用户数", "现在用户数"],
    more: (k: number) => `更早的 ${n(k)} 个在应用里看。`,
    how: "怎么看这一页", howText: (m: string) => raw(`判定的规则写在<a href="${m}/verdict">说明书</a>里，数据看不到的部分列在<a href="${m}/limits">这里看不到什么</a>。`),
    app: "在应用里打开战绩",
  },
};

/** A table of the plain pages: a column named in `num` is set right. */
export const tableOf = (cols: string[], rows: (string | Raw)[][], num: number[]) => html`<div class="md-table"><table><thead><tr>${cols.map((c, i) => html`<th${num.includes(i) ? raw(' class="n"') : null}>${c}</th>`)}</tr></thead>
<tbody>${rows.map((r) => html`<tr>${r.map((c, i) => html`<td${num.includes(i) ? raw(' class="n"') : null}>${c}</td>`)}</tr>
`)}</tbody></table></div>`;

/** A keyword, linked to its page while the site has one. */
export const termLink = (term: string, has: (term: string) => boolean): Raw => (has(term) ? html`<a href="${termPath(term)}" translate="no">${term}</a>` : html`<span translate="no">${term}</span>`);

function recordHtml(tpl: string, landing: string, r: TrackRecord | null, p: Payoff | null, has: (term: string) => boolean, lang: BlogLang): string {
  const w = TEXT[lang], calls = CALLS[lang];
  const bands = p?.bands.filter((b) => b.n) ?? [], first = bands[0], last = bands[bands.length - 1];
  const points = r ? r.rules.flatMap((x) => (["GO", "WATCH"] as const).flatMap((v) => x.checkpoints[v].filter((c) => c.measured).map((c): [number, "GO" | "WATCH", Checkpoint] => [x.rule, v, c]))) : [];
  return page(tpl, landing, {
    lang, path: recordPath(lang), title: `${w.title} | Nichedawn`, description: `${w.lede}.`.replace(/([\u4e00-\u9fff])\.$/, "$1。"), alternates: { en: recordPath("en"), zh: recordPath("zh") },
    head: html`<meta property="og:type" content="website">`,
    main: html`<article class="bgpost">
<header class="bghead"><h1>${w.h1}</h1><p>${w.lede}</p>${(r?.to || p?.day) && html`
<p class="bgfacts"><span>${w.updated} ${time((r?.to || p?.day)!)}</span></p>`}</header>
<div class="md">
${r ? html`<p>${w.flagged(r)}${r.flagged < 30 && html`${lang === "en" && " "}${w.few}`}</p>
${r.rules.length > 1 ? html`<h2>${w.rules}</h2>
<p>${w.rulesText}</p>
${tableOf(w.ruleCols, r.rules.map((x) => [w.rule(x.rule), time(x.from), n(x.GO), n(x.WATCH)]), [2, 3])}` : null}
<h2>${w.after}</h2>
<p>${w.afterText}${!points.length && html`${lang === "en" && " "}${w.wait(plus(r.from, R.checkpoints[0]))}`}</p>
${points.length ? tableOf(w.cols, points.map(([rule, v, c]) => [w.rule(rule), calls[v], w.days(c.days), w.of(c.measured, c.due), w.of(c.k1, c.measured), w.of(c.k10, c.measured), n(c.median)]), [2, 3, 4, 5, 6]) : null}` : html`<p>${w.none}</p>`}
${p && first && last && first !== last && first.to !== null ? html`<h2>${w.late}</h2>
<p>${w.lateText(p, first, last)}</p>
${tableOf(w.lateCols, bands.map((b) => [w.band(b), n(b.n), n(b.k1), pct(b.k1, b.n), n(b.median_users)]), [1, 2, 3, 4])}
<p>${w.from(p)}</p>` : null}
${r ? html`<h2>${w.every}</h2>
${tableOf(w.everyCols, r.rows.slice(0, ROWS).map((o) => [time(o.day), w.rule(o.rule), calls[o.verdict], termLink(o.term, has), n(o.users), n(o.now)]), [4, 5])}
${r.rows.length > ROWS && html`<p>${w.more(r.rows.length - ROWS)}</p>`}` : null}
<h2>${w.how}</h2>
<p>${w.howText(manualPath(lang))}</p>
</div>
<footer class="bgend"><p class="bgfacts"><a href="/app/record">${w.app}</a></p></footer>
</article>`,
  });
}

/** What the build writes, by its place under public/record/. `has` says which keywords have a page of their own. */
export const recordFiles = (tpl: string, landing: string, r: TrackRecord | null, p: Payoff | null, has: (term: string) => boolean): Record<string, string> =>
  Object.fromEntries(BLOG_LANGS.map((l) => [`${l}.txt`, recordHtml(tpl, landing, r, p, has, l)]));

export const recordUrls = (day?: string): { path: string; day?: string }[] => BLOG_LANGS.map((l) => ({ path: recordPath(l), day }));

/** The file under public/ that answers an address, or null. */
export const recordFile = (pathname: string): string | null => (pathname === RECORD_PAGE ? "/record/en.txt" : pathname === `${RECORD_PAGE}/zh` ? "/record/zh.txt" : null);
