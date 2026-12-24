/**
 * The reports (/report): the list of them all, and the weekly one: one public page a week (/report/<its last day>, Chinese under /report/zh/) with the ten new keywords that
 * moved most and a few totals of the store. The app's own week (weekly.ts, /app/week) is the last seven days and holds everything; this is a
 * calendar week, Monday to Sunday, that stays as it was once it is over, and it never holds more than the ten.
 *
 * The scan's folders are deleted after SCAN.keepRunsDays, so a finished week is kept as DATA_DIR/reports/<its last day>.json: the
 * scan writes it (scripts/reports.ts). That folder is not copied to the site.
 */
import { html, raw } from "../lean/html";
import { evidenceOfTerm, reading } from "../web/lib/reading";
import { termsFromCsv, type Term } from "../web/lib/model";
import { zh } from "../web/shell/zh";
import { BLOG_LANGS, jsonLd, page, TAG, type BlogLang, type Listed } from "./blog";
import { APP, REPORT } from "./config";
import { manualPath } from "./manual";
import { CALLS, tableOf, termLink } from "./recordpage";
import { ORIGIN } from "./summary";
import type { DayMeta, VerdictKind } from "./types";

export interface ReportRow {
  term: string;
  call: VerdictKind;
  /** why, in the words of web/lib/reading.ts */
  why: string;
  /** new extensions with the keyword, days since the first of them, users of the biggest and how many it gains a day */
  entrants: number;
  age: number;
  users: number;
  pace: number;
}
export interface Report {
  /** Monday and Sunday of the week */
  from: string;
  to: string;
  /** scans made in it: fewer than seven are said on the page */
  scans: number;
  listed: number;
  new: number;
  gone: number;
  /** different keywords judged, and how many of them were called Build now or Watch at their latest reading */
  checked: number;
  go: number;
  watch: number;
  top: ReportRow[];
}

const DAY = 864e5;
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
/** The Sunday that ends the week of a day. */
export const weekEnd = (day: string) => plus(day, (7 - new Date(`${day}T00:00:00Z`).getUTCDay()) % 7);
/** The weeks that are over among these scan days: their Sunday has been scanned, or a later day. */
export function weeksOver(days: string[]): string[] {
  const last = [...days].sort().pop() ?? "";
  return [...new Set(days.map(weekEnd))].filter((end) => end <= last).sort();
}

/** May a keyword be on the list: new, more than one extension by more than one publisher, users coming, not spam and nobody owns it. */
const rises = (t: Term) => t.entrants >= 2 && t.age <= REPORT.newDays && t.pace >= 1 && t.big === 0 && t.status !== "Suspected spam" && t.status !== "Taken" && !t.tags.includes("single-publisher") && !t.tags.includes("restricted");

/** The report of the week that ends on `to`, from its scans; null when there was none. */
export function weekReport(to: string, scans: { day: string; meta: DayMeta; judged: string }[]): Report | null {
  const from = plus(to, -6), days = scans.filter((d) => d.day >= from && d.day <= to).sort((a, b) => (a.day < b.day ? -1 : 1));
  if (!days.length) return null;
  const terms = new Map<string, Term>();
  for (const d of days) for (const t of termsFromCsv(d.judged)) terms.set(t.term, t);
  const all = [...terms.values()], sum = (k: "new" | "gone") => days.reduce((n, d) => n + (d.meta[k] || 0), 0);
  // two keywords cut from one name ("kilworks", "translator by kilworks") are one thing: the first of them stands for it
  const led = new Set<string>(), top: ReportRow[] = [];
  for (const t of all.filter(rises).sort((a, b) => b.pace - a.pace || (a.term < b.term ? -1 : 1))) {
    if (led.has(t.leader)) continue;
    led.add(t.leader);
    top.push({ term: t.term, call: t.verdict as VerdictKind, why: reading(evidenceOfTerm(t)).why, entrants: t.entrants, age: t.age, users: t.leaderUsers, pace: Math.round(t.pace) });
    if (top.length === REPORT.top) break;
  }
  return { from, to, scans: days.length, listed: days[days.length - 1].meta.ids, new: sum("new"), gone: sum("gone"), checked: all.length, go: all.filter((t) => t.verdict === "GO").length, watch: all.filter((t) => t.verdict === "WATCH").length, top };
}

// ---------------------------------------------------------------- the pages

export const REPORTS = "/report";
export const weeklyPath = (lang: BlogLang, day = "") => REPORTS + (lang === "en" ? "" : `/${lang}`) + (day && `/${day}`);

const n = (v: number) => v.toLocaleString("en-US");
const s = (v: number, one: string) => `${n(v)} ${one}${v === 1 ? "" : "s"}`;
const part = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
/** "14–20 December 2026", "28 December 2026 – 3 January 2027"; "2026 年 12 月 14–20 日" */
export function span(from: string, to: string, lang: BlogLang): string {
  const [y, m, d] = from.split("-").map(Number), [y2, m2, d2] = to.split("-").map(Number), same = y === y2 && m === m2;
  if (lang === "zh") return same ? `${y} 年 ${m} 月 ${d}–${d2} 日` : `${y} 年 ${m} 月 ${d} 日 – ${y === y2 ? "" : `${y2} 年 `}${m2} 月 ${d2} 日`;
  const long = part(to, { day: "numeric", month: "long", year: "numeric" });
  return same ? `${d}–${long}` : `${part(from, { day: "numeric", month: "long", ...(y === y2 ? {} : { year: "numeric" }) })} – ${long}`;
}

const TEXT = {
  en: {
    name: "Reports", lede: "Every week, the ten new Chrome extension keywords that moved most, and what changed in the Chrome Web Store", yearly: "A look back at the whole year, and every week the ten new Chrome extension keywords that moved most", none: "The first report comes out when this week is over",
    title: (w: string) => `New Chrome extension keywords, ${w}`,
    about: (r: Report) => (r.top.length ? `The new keywords in Chrome extension names that moved most: ${r.top.slice(0, 3).map((x) => x.term).join(", ")}${r.top.length > 3 ? " and more" : ""}. ${s(r.new, "new extension")} joined the store.` : `${s(r.new, "new extension")} joined the Chrome Web Store and ${n(r.gone)} left it.`),
    sum: (r: Report) => `${s(r.new, "new extension")} joined the Chrome Web Store this week and ${n(r.gone)} left it. At the end of the week it listed ${n(r.listed)}. The scan judged ${s(r.checked, "keyword")}: ${n(r.go)} Build now, ${n(r.watch)} Watch, the others Skip.`,
    short: (k: number) => `This week had ${s(k, "scan")} instead of seven, so the totals cover part of it.`,
    list: "New keywords that moved most", cols: ["Keyword", "Call", "New extensions", "Days since first", "Users of biggest", "Gained a day"],
    empty: "No new keyword moved enough this week to be listed.",
    how: "How the list is made",
    howText: (m: string) => raw(`A keyword is a word or a few words that keep turning up in the names of new extensions. The list takes keywords whose first extension launched at most ${REPORT.newDays} days before, with at least two new extensions and no extension at 10,000 users. They are in the order of how many users their biggest new extension gained a day since it launched. A keyword can move and still be a Skip: that means it is late or crowded for one more copy. The rules are in the <a href="${m}/verdict">User Manual</a>.`),
    more: "This is the top ten. All keywords, with their trend and who is in them, are in the app.", app: "Open this week in the app", all: "All reports", newer: "Next week", older: "Week before", pager: "More reports",
  },
  zh: {
    name: "报告", lede: "每周一页：变化最大的十个 Chrome 插件新关键词，以及 Chrome 应用商店的变动", yearly: "全年回顾，以及每周变化最大的十个 Chrome 插件新关键词", none: "本周结束后发布第一份报告",
    title: (w: string) => `Chrome 插件新关键词周报，${w}`,
    about: (r: Report) => (r.top.length ? `本周 Chrome 插件名里变化最大的新关键词：${r.top.slice(0, 3).map((x) => x.term).join("、")}${r.top.length > 3 ? "等" : ""}。商店新增 ${n(r.new)} 个插件。` : `Chrome 应用商店本周新增 ${n(r.new)} 个插件，下架 ${n(r.gone)} 个。`),
    sum: (r: Report) => `本周 Chrome 应用商店新增 ${n(r.new)} 个插件，下架 ${n(r.gone)} 个，周末时共有 ${n(r.listed)} 个。扫描判定了 ${n(r.checked)} 个关键词：“现在做”${n(r.go)} 个，“观察”${n(r.watch)} 个，其余是“跳过”。`,
    short: (k: number) => `本周只扫描了 ${k} 次，不是七次，所以总数只覆盖一部分日子。`,
    list: "变化最大的新关键词", cols: ["关键词", "判定", "新插件", "首个上架天数", "最大的用户数", "每天新增"],
    empty: "本周没有新关键词的变化大到能上榜。",
    how: "这个列表怎么来的",
    howText: (m: string) => raw(`关键词是在新插件名字里反复出现的一个或几个词。上榜的条件：首个插件上架不超过 ${REPORT.newDays} 天，至少有两个新插件，而且没有插件达到 10,000 用户。按最大的新插件上架以来平均每天新增多少用户排列。涨得快的词也可能是“跳过”，意思是再做一个已经晚了，或者太拥挤。规则写在<a href="${m}/verdict">说明书</a>里。`),
    more: "这里只列前十。全部关键词以及它们的走势和对手在应用里看。", app: "在应用里看本周", all: "全部报告", newer: "下一周", older: "上一周", pager: "更多报告",
  },
};

const both = (day = "") => ({ en: weeklyPath("en", day), zh: weeklyPath("zh", day) });

/** What the build writes, by its place under public/report/. `reports` newest first; `has` says which keywords have a page of their own; `years` are the yearly reports (yearpage.ts), which the list puts first. */
export function weeklyFiles(tpl: string, landing: string, reports: Report[], has: (term: string) => boolean, years?: Record<BlogLang, Listed[]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of BLOG_LANGS) {
    const w = TEXT[l], yearly = years?.[l] ?? [], lede = yearly.length ? w.yearly : w.lede;
    const list = [...yearly, ...reports.map((r) => ({ day: r.to, path: weeklyPath(l, r.to), title: w.title(span(r.from, r.to, l)), description: w.about(r) }))];
    out[`${l}/index.txt`] = page(tpl, landing, {
      lang: l, path: weeklyPath(l), title: `${w.name} | Nichedawn`, description: lede, alternates: both(),
      head: html`<meta property="og:type" content="website">`,
      main: html`<header class="bghead"><h1>${w.name}</h1><p>${lede}</p></header>
${list.length ? html`<ul class="bglist">${list.map((r) => html`<li><time datetime="${r.day}">${r.day}</time><div><h2><a href="${r.path}">${r.title}</a></h2><p>${r.description}</p></div></li>`)}</ul>` : html`<p class="bgnone">${w.none}</p>`}`,
    });
    reports.forEach((r, i) => {
      const path = weeklyPath(l, r.to), title = w.title(span(r.from, r.to, l)), newer = reports[i - 1], older = reports[i + 1];
      const step = (x: Report | undefined, label: string, cls: string) => (x ? html`<a class="${cls}" href="${weeklyPath(l, x.to)}"><span>${label}</span>${span(x.from, x.to, l)}</a>` : html`<i></i>`);
      const org = { "@type": "Organization", name: "Nichedawn", url: `${ORIGIN}/` };
      out[`${l}/${r.to}.txt`] = page(tpl, landing, {
        lang: l, path, title: `${title} | Nichedawn`, description: w.about(r), alternates: both(r.to),
        head: html`<meta property="og:type" content="article">
<meta property="article:published_time" content="${r.to}">
${jsonLd({ "@context": "https://schema.org", "@type": "Article", headline: title, description: w.about(r), inLanguage: TAG[l], datePublished: r.to, dateModified: r.to, mainEntityOfPage: ORIGIN + path, author: org, publisher: org })}`,
        main: html`<article class="bgpost">
<header class="bghead"><h1>${title}</h1></header>
<div class="md">
<p>${w.sum(r)}${r.scans < 7 && html`${l === "en" && " "}${w.short(r.scans)}`}</p>
<h2>${w.list}</h2>
${r.top.length ? html`${tableOf(w.cols, r.top.map((x) => [html`${termLink(x.term, has)}<br><small>${l === "zh" ? zh(x.why) ?? x.why : x.why}</small>`, CALLS[l][x.call], n(x.entrants), n(x.age), n(x.users), `+${n(x.pace)}`]), [2, 3, 4, 5])}
<p>${w.more}</p>` : html`<p>${w.empty}</p>`}
<h2>${w.how}</h2>
<p>${w.howText(manualPath(l))}</p>
</div>
<footer class="bgend"><p class="bgfacts"><a href="${weeklyPath(l)}">${w.all}</a><a href="${APP}/week">${w.app}</a></p>
${newer || older ? html`<nav class="docpager" aria-label="${w.pager}">${step(newer, w.newer, "prev")}${step(older, w.older, "next")}</nav>` : null}</footer>
</article>`,
      });
    });
  }
  return out;
}

/** Their addresses for the sitemap. */
export const weeklyUrls = (reports: Report[]): { path: string; day?: string }[] =>
  reports.length ? BLOG_LANGS.flatMap((l) => [{ path: weeklyPath(l), day: reports[0].to }, ...reports.map((r) => ({ path: weeklyPath(l, r.to), day: r.to }))]) : [];

/** Where an address of the weekly report from before it stood with the others (/weekly, until December 2026) leads now, or null. */
export const movedReport = (pathname: string): string | null => (/^\/weekly(?:\/zh)?(?:\/\d{4}-\d{2}-\d{2})?\/?$/.test(pathname) ? pathname.replace("/weekly", REPORTS).replace(/\/$/, "") : null);

/** The file under public/ that answers the list's address or a weekly report's, or null. */
export function weeklyFile(pathname: string): string | null {
  const m = pathname.match(/^\/report(?:\/(zh))?(?:\/(\d{4}-\d{2}-\d{2}))?$/);
  return m && `${REPORTS}/${m[1] ?? "en"}/${m[2] ?? "index"}.txt`;
}
