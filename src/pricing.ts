/**
 * What Pro costs and gives, as a plain page (/pricing, and /pricing/zh in Chinese) that reads without a script or a login:
 * Alipay and WeChat Pay ask for that of a site that takes their payments. The build writes the frame (pricingFiles), and the
 * Worker puts the prices and limits of the moment into it (pricingPage), since both are changed on the admin pages. While Pro is not sold the page is not there.
 */
import { html, raw } from "../lean/html";
import { FEATURE } from "../web/lib/features";
import { zh } from "../web/shell/zh";
import { page, type BlogLang } from "./blog";
import { APP, CONTACT, PRO } from "./config";
import { FEATURES } from "./features";
import type { Limit, ProPlan, ProSale, Rules } from "./me";

export const PRICING = "/pricing";
export const pricingPath = (lang: BlogLang) => (lang === "en" ? PRICING : `${PRICING}/${lang}`);
const STAND_IN = "<!--pricing-->";

const WORDS = {
  en: {
    title: "Pricing", lede: "A free account is for trying things out. Pro is for days when you work with the data",
    plan: { day: "1 day", month: `${PRO.days.month} days`, year: "1 year" }, once: "Paid once", start: `Start it within ${PRO.startDays} days`, saves: (n: number) => `${n}% less than month by month`, buy: "Buy",
    what: "What you get", feature: "Uses a day", free: "Free account", pro: "Pro", none: "No limit", closed: "–",
    same: "Without a limit in both", ads: "Sponsors on the site", shown: "Shown", hidden: "Hidden",
    how: "Good to know",
    facts: [
      "You pay in yuan with Alipay or WeChat Pay, on a page of Stripe. WeChat Pay shows a code to scan, so open it on a computer",
      `${PRO.days.month} days and a year start as soon as the payment is through. Nothing is sent to you: the higher limits are on your account`,
      `You start a single day yourself on the account page, within ${PRO.startDays} days of paying, and it lasts 24 hours. After those ${PRO.startDays} days it is gone`,
      "It does not renew itself. Buy again whenever you like, and the days are added to the end",
      `If you are not happy with it, ask for your money back on the account page within ${PRO.refundDays} days. You get all of it. A single day can be sent back until you start it`,
      "The counts start again every day at 00:00 UTC. A check made by an AI app counts as an instant check too",
      "Cards and subscriptions for other countries are not open yet",
    ],
    terms: "Terms of use", privacy: "Privacy policy", seller: "特定商取引法に基づく表記",
  },
  zh: {
    title: "价格", lede: "免费账号用来体验，Pro 留给真正要用数据干活的日子",
    plan: { day: "1 天", month: `${PRO.days.month} 天`, year: "1 年" }, once: "一次性付款", start: `${PRO.startDays} 天内启用`, saves: (n: number) => `比按月买省 ${n}%`, buy: "购买",
    what: "包含什么", feature: "每天次数", free: "免费账号", pro: "Pro", none: "不限", closed: "–",
    same: "两种都不限次数", ads: "网站上的赞助", shown: "显示", hidden: "不显示",
    how: "购买前请看",
    facts: [
      "以人民币标价，在 Stripe 的页面上用支付宝或微信支付付款。微信支付要扫码，请在电脑上打开",
      `${PRO.days.month} 天和 1 年在付款成功后马上生效，直接加在你的账号上，不寄送任何东西`,
      `1 天的由你在账号页自己启用，启用后 24 小时有效。付款后 ${PRO.startDays} 天内没有启用就作废`,
      "到期不会自动续费。随时可以再买，天数接在后面",
      `不满意的话，付款后 ${PRO.refundDays} 天内在账号页申请，全额退款。1 天的启用后不能退`,
      "每天的次数在 UTC 0 点（北京时间早上 8 点）重新开始。AI 应用里的查词也算一次即时查词",
      "其他国家的银行卡和订阅还没开放",
    ],
    terms: "使用条款", privacy: "隐私政策", seller: "特定商取引法に基づく表記",
  },
};

/** The page without its middle, for the build to write under public/pricing/. */
export const pricingFiles = (tpl: string, landing: string): Record<string, string> => Object.fromEntries((["en", "zh"] as const).map((lang) => {
  const w = WORDS[lang];
  return [`${lang}.txt`, page(tpl, landing, {
    lang, path: pricingPath(lang), title: `${w.title} | Nichedawn`, description: w.lede, alternates: { en: pricingPath("en"), zh: pricingPath("zh") },
    head: html`<meta property="og:type" content="website">`, main: raw(STAND_IN),
  })];
}));

/** The file under public/ behind an address, or null when it is not this page. */
export const pricingLang = (pathname: string): BlogLang | null => (pathname === pricingPath("en") ? "en" : pathname === pricingPath("zh") ? "zh" : null);
export const pricingFile = (lang: BlogLang) => `${PRICING}/${lang}.txt`;

/** How much a year saves over twelve times 30 days, in whole percent; 0 when it saves nothing. */
export const yearSaves = (s: ProSale) => Math.max(0, Math.round(100 - (100 * s.year) / (12 * s.month)));

export function pricingPage(frame: string, lang: BlogLang, sale: ProSale, rules: Rules): string {
  const w = WORDS[lang], name = (f: (typeof FEATURES)[number]) => (lang === "zh" ? zh(FEATURE[f]) : null) ?? FEATURE[f];
  const cell = (l: Limit) => (l === null ? w.none : l === 0 ? w.closed : l.toLocaleString("en-US"));
  const of = FEATURES.map((f) => ({ f, ...rules.features[f] })), differ = of.filter((x) => x.member !== x.pro), same = of.filter((x) => x.member === null && x.pro === null);
  const saves = yearSaves(sale);
  const offer = (plan: ProPlan, more: string) => html`<li><h2>${w.plan[plan]}</h2><p class="prprice">¥${String(sale[plan])}</p><p>${w.once}</p>${more && html`<p>${more}</p>`}<a class="btn${plan === "year" ? " primary" : ""}" href="${APP}/account#pro" aria-label="${`${w.buy}: ${w.plan[plan]}`}">${w.buy}</a></li>`;
  const main = html`<header class="bghead"><h1>${w.title}</h1><p>${w.lede}</p></header>
<ul class="proffer">${offer("day", w.start)}${offer("month", "")}${offer("year", saves ? w.saves(saves) : "")}</ul>
<section class="md"><h2>${w.what}</h2>
<table class="prtable"><thead><tr><th>${w.feature}</th><th>${w.free}</th><th>${w.pro}</th></tr></thead>
<tbody>${differ.map((x) => html`<tr><td>${name(x.f)}</td><td>${cell(x.member)}</td><td>${cell(x.pro)}</td></tr>`)}<tr><td>${w.ads}</td><td>${w.shown}</td><td>${w.hidden}</td></tr></tbody></table>
${same.length ? html`<p class="prsame"><span>${w.same}</span>${same.map((x) => html`<span>${name(x.f)}</span>`)}</p>` : null}
<h2>${w.how}</h2>
<ul>${w.facts.map((f) => html`<li>${f}</li>`)}</ul></section>
<p class="bgfacts"><a href="/legal/${lang === "zh" ? "zh/" : ""}terms">${w.terms}</a><a href="/legal/${lang === "zh" ? "zh/" : ""}privacy">${w.privacy}</a><a href="/legal/${lang === "zh" ? "zh/" : ""}commerce">${w.seller}</a><a href="mailto:${CONTACT}">${CONTACT}</a></p>`.value;
  return frame.replace(STAND_IN, () => main);
}
