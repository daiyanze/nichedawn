/**
 * What Pro costs and gives, as a plain page (/pricing, and /pricing/zh in Chinese) that reads without a script or a login:
 * Alipay and WeChat Pay ask for that of a site that takes their payments. The build writes the frame (pricingFiles), and the
 * Worker puts the prices and limits of the moment into it (pricingPage), since both are changed on the admin pages. While Pro is not sold the page is not there.
 * It shows one way to pay at a time: by card in US dollars (prosub.ts) or in yuan (pro.ts). English begins with the first and Chinese with the second, and a link leads to the other.
 */
import { html, raw } from "../lean/html";
import { FEATURE } from "../web/lib/features";
import { zh } from "../web/shell/zh";
import { page, type BlogLang } from "./blog";
import { APP, CONTACT, PRO } from "./config";
import { FEATURES } from "./features";
import type { Limit, ProOffer, Rules } from "./me";

export const PRICING = "/pricing";
export const pricingPath = (lang: BlogLang) => (lang === "en" ? PRICING : `${PRICING}/${lang}`);
const STAND_IN = "<!--pricing-->";

const WORDS = {
  en: {
    title: "Pricing", lede: "A free account is for trying things out. Pro is for days when you work with the data",
    pay: { usd: "US dollars, by card", yuan: "Yuan, Alipay or WeChat Pay" }, ways: "How to pay", monthly: "Monthly", yearly: "Yearly", per: { month: "a month", year: "a year" }, renews: "Renews until you cancel", subscribe: "Subscribe",
    plan: { day: "1 day", month: `${PRO.days.month} days`, year: "1 year" }, once: "Paid once", start: `Start it within ${PRO.startDays} days`, saves: (n: number) => `${n}% less than month by month`, buy: "Buy",
    what: "What you get", feature: "Uses a day", free: "Free account", pro: "Pro", none: "No limit", closed: "–",
    same: "Without a limit in both", ads: "Sponsors on the site", shown: "Shown", hidden: "Hidden",
    how: "Good to know",
    card: [
      "You pay by card, Apple Pay, Google Pay or Link on a page of Stripe, which can show the price in your own currency. Taxes are included",
      "The seller on your receipt is Link, a company of Stripe. Your card statement says LINK.COM",
      "A subscription starts as soon as the payment is through, and renews itself. Cancel on the account page whenever you like: it then runs to the end of what you paid",
      `A single day is paid once. You start it yourself on the account page, within ${PRO.startDays} days of paying, and it lasts 24 hours. After those ${PRO.startDays} days it is gone`,
      `If you are not happy with a subscription, ask for your money back on the account page within ${PRO.refundDays} days of subscribing. You get all of it as long as no day went past the numbers of a free account, and Pro ends at once. A single day can be sent back until you start it`,
      "This way is not open to buyers in China. They can pay in yuan with Alipay or WeChat Pay",
    ],
    facts: [
      "You pay in yuan with Alipay or WeChat Pay, on a page of Stripe. WeChat Pay shows a code to scan, so open it on a computer",
      `${PRO.days.month} days and a year start as soon as the payment is through. Nothing is sent to you: the higher limits are on your account`,
      `You start a single day yourself on the account page, within ${PRO.startDays} days of paying, and it lasts 24 hours. After those ${PRO.startDays} days it is gone`,
      "It does not renew itself. Buy again whenever you like, and the days are added to the end",
      `If you are not happy with it, ask for your money back on the account page within ${PRO.refundDays} days. You get all of it as long as no day went past the numbers of a free account. A single day can be sent back until you start it`,
    ],
    both: ["The counts start again every day at 00:00 UTC. A check made by an AI app counts as an instant check too"],
    terms: "Terms of use", privacy: "Privacy policy", seller: "特定商取引法に基づく表記",
  },
  zh: {
    title: "价格", lede: "免费账号用来体验，Pro 留给真正要用数据干活的日子",
    pay: { usd: "美元，信用卡", yuan: "人民币，支付宝或微信" }, ways: "付款方式", monthly: "按月", yearly: "按年", per: { month: "每月", year: "每年" }, renews: "自动续费，随时可取消", subscribe: "订阅",
    plan: { day: "1 天", month: `${PRO.days.month} 天`, year: "1 年" }, once: "一次性付款", start: `${PRO.startDays} 天内启用`, saves: (n: number) => `比按月买省 ${n}%`, buy: "购买",
    what: "包含什么", feature: "每天次数", free: "免费账号", pro: "Pro", none: "不限", closed: "–",
    same: "两种都不限次数", ads: "网站上的赞助", shown: "显示", hidden: "不显示",
    how: "购买前请看",
    card: [
      "在 Stripe 的页面上用信用卡、Apple Pay、Google Pay 或 Link 付款，页面可能换算成你当地的货币。价格已含税",
      "收据上的卖家是 Stripe 旗下的 Link，信用卡账单上显示 LINK.COM",
      "订阅在付款成功后马上生效，到期自动续费。随时可以在账号页取消，取消后用到已付的这一期结束",
      `1 天的只付一次，由你在账号页自己启用，启用后 24 小时有效。付款后 ${PRO.startDays} 天内没有启用就作废`,
      `订阅不满意的话，${PRO.refundDays} 天内在账号页申请，只要每天都没超过免费账号的次数，就全额退款，Pro 随即结束。1 天的启用后不能退`,
      "这种方式不向中国的买家开放，请用人民币付款",
    ],
    facts: [
      "以人民币标价，在 Stripe 的页面上用支付宝或微信支付付款。微信支付要扫码，请在电脑上打开",
      `${PRO.days.month} 天和 1 年在付款成功后马上生效，直接加在你的账号上，不寄送任何东西`,
      `1 天的由你在账号页自己启用，启用后 24 小时有效。付款后 ${PRO.startDays} 天内没有启用就作废`,
      "到期不会自动续费。随时可以再买，天数接在后面",
      `不满意的话，付款后 ${PRO.refundDays} 天内在账号页申请，只要每天都没超过免费账号的次数，就全额退款。1 天的启用后不能退`,
    ],
    both: ["每天的次数在 UTC 0 点（北京时间早上 8 点）重新开始。AI 应用里的查词也算一次即时查词"],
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

/** How much a year saves over twelve months, in whole percent; 0 when it saves nothing. */
export const yearSaves = (s: { month: number; year: number }) => Math.max(0, Math.round(100 - (100 * s.year) / (12 * s.month)));

export function pricingPage(frame: string, lang: BlogLang, offer: ProOffer, rules: Rules, pay: string | null = null): string {
  const w = WORDS[lang], name = (f: (typeof FEATURES)[number]) => (lang === "zh" ? zh(FEATURE[f]) : null) ?? FEATURE[f];
  const cell = (l: Limit) => (l === null ? w.none : l === 0 ? w.closed : l.toLocaleString("en-US"));
  const of = FEATURES.map((f) => ({ f, ...rules.features[f] })), differ = of.filter((x) => x.member !== x.pro), same = of.filter((x) => x.member === null && x.pro === null);
  const { once, sub } = offer, card = !!sub && (!once || (pay ? pay === "usd" : lang === "en")), way = card ? "usd" : "yuan";
  const plan = (title: string, price: string, lines: string[], buy: string, primary = false) => html`<li><h2>${title}</h2><p class="prprice">${price}</p>${lines.map((l) => html`<p>${l}</p>`)}<a class="btn${primary ? " primary" : ""}" href="${APP}/account?pay=${way}#pro" aria-label="${`${buy}: ${title}`}">${buy}</a></li>`;
  const less = (s: { month: number; year: number }) => (yearSaves(s) ? [w.saves(yearSaves(s))] : []);
  const plans = card
    ? [plan(w.plan.day, `$${sub!.day}`, [w.once, w.start], w.buy), plan(w.monthly, `$${sub!.month}`, [w.per.month, w.renews], w.subscribe), plan(w.yearly, `$${sub!.year}`, [w.per.year, w.renews, ...less(sub!)], w.subscribe, true)]
    : [plan(w.plan.day, `¥${once!.day}`, [w.once, w.start], w.buy), plan(w.plan.month, `¥${once!.month}`, [w.once], w.buy), plan(w.plan.year, `¥${once!.year}`, [w.once, ...less(once!)], w.buy, true)];
  const ways = once && sub ? html`<nav class="prways" aria-label="${w.ways}">${(["usd", "yuan"] as const).map((x) => html`<a href="?pay=${x}"${x === way ? raw(' aria-current="true"') : null}>${w.pay[x]}</a>`)}</nav>` : null;
  const main = html`<header class="bghead"><h1>${w.title}</h1><p>${w.lede}</p></header>
${ways}<ul class="proffer">${plans}</ul>
<section class="md"><h2>${w.what}</h2>
<table class="prtable"><thead><tr><th>${w.feature}</th><th>${w.free}</th><th>${w.pro}</th></tr></thead>
<tbody>${differ.map((x) => html`<tr><td>${name(x.f)}</td><td>${cell(x.member)}</td><td>${cell(x.pro)}</td></tr>`)}<tr><td>${w.ads}</td><td>${w.shown}</td><td>${w.hidden}</td></tr></tbody></table>
${same.length ? html`<p class="prsame"><span>${w.same}</span>${same.map((x) => html`<span>${name(x.f)}</span>`)}</p>` : null}
<h2>${w.how}</h2>
<ul>${[...(card ? w.card : w.facts), ...w.both].map((f) => html`<li>${f}</li>`)}</ul></section>
<p class="bgfacts"><a href="/legal/${lang === "zh" ? "zh/" : ""}terms">${w.terms}</a><a href="/legal/${lang === "zh" ? "zh/" : ""}privacy">${w.privacy}</a><a href="/legal/${lang === "zh" ? "zh/" : ""}commerce">${w.seller}</a><a href="mailto:${CONTACT}">${CONTACT}</a></p>`.value;
  return frame.replace(STAND_IN, () => main);
}
